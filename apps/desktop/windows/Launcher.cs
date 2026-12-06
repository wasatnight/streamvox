using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("StreamVox by VoxTexto")]
[assembly: AssemblyProduct("StreamVox by VoxTexto")]
[assembly: AssemblyCompany("VoxTexto")]
[assembly: AssemblyVersion("0.2.0.5")]
[assembly: AssemblyInformationalVersion("0.2.0-beta.5")]

internal sealed class Studio : Form
{
    private const string Address = "http://127.0.0.1:4783";
    private const int DwmCaptionColor = 35;
    private const int DwmTextColor = 36;
    private const int DwmDefaultColor = -1;
    private readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    private readonly string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StreamVox");
    private readonly Label message = new Label { AutoSize = true, ForeColor = Color.White, MaximumSize = new Size(560, 0) };
    private readonly Button retry = new Button { Text = "Reintentar", AutoSize = true, Visible = false };
    private readonly Button logs = new Button { Text = "Abrir registro", AutoSize = true, Visible = false };
    private readonly FlowLayoutPanel progress = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, Padding = new Padding(24) };
    private readonly CancellationTokenSource closing = new CancellationTokenSource();
    private readonly object processLock = new object();
    private readonly object logLock = new object();
    private ProcessJob job;
    private Process service;
    private WebView2 browser;
    private bool microphoneApproved;

    [STAThread]
    private static void Main()
    {
        bool first;
        using (var instance = new Mutex(true, @"Local\StreamVox-by-VoxTexto", out first))
        {
            if (!first)
            {
                MessageBox.Show("StreamVox ya está abierto.", "StreamVox");
                return;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Studio());
        }
    }

    public Studio()
    {
        Text = "StreamVox by VoxTexto";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1260, 820);
        MinimumSize = new Size(380, 580);
        BackColor = Color.FromArgb(21, 14, 30);
        message.Font = new Font("Segoe UI", 12);
        progress.Controls.AddRange(new Control[] { message, retry, logs });
        Controls.Add(progress);
        Shown += async delegate { await Start(); };
        retry.Click += async delegate { await Start(); };
        logs.Click += delegate { if (Directory.Exists(data)) Process.Start("explorer.exe", Quote(data)); };
        FormClosing += delegate { closing.Cancel(); Stop(); };
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        ApplyCaptionColors(false);
    }

    protected override void OnActivated(EventArgs e)
    {
        base.OnActivated(e);
        ApplyCaptionColors(true);
    }

    protected override void OnDeactivate(EventArgs e)
    {
        base.OnDeactivate(e);
        ApplyCaptionColors(false);
    }

    protected override void OnSystemColorsChanged(EventArgs e)
    {
        base.OnSystemColorsChanged(e);
        ApplyCaptionColors(ActiveForm == this);
    }

    private void ApplyCaptionColors(bool active)
    {
        if (!IsHandleCreated) return;

        int background = DwmDefaultColor;
        int foreground = DwmDefaultColor;
        if (!SystemInformation.HighContrast)
        {
            background = ColorTranslator.ToWin32(active ? Color.FromArgb(52, 32, 67) : Color.FromArgb(32, 20, 44));
            foreground = ColorTranslator.ToWin32(active ? Color.FromArgb(252, 242, 255) : Color.FromArgb(225, 204, 233));
        }

        // Windows versions without caption color support retain the system colors.
        if (DwmSetWindowAttribute(Handle, DwmCaptionColor, ref background, sizeof(int)) >= 0)
            DwmSetWindowAttribute(Handle, DwmTextColor, ref foreground, sizeof(int));
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    private async Task Start()
    {
        retry.Visible = logs.Visible = false;
        message.Text = "Iniciando StreamVox…";
        try
        {
            Directory.CreateDirectory(data);
            using (var http = new HttpClient(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false }))
            {
                http.Timeout = TimeSpan.FromSeconds(1);
                if (await Reached(http, "/v1/status", null))
                    throw new InvalidOperationException("El puerto 4783 ya está en uso. Cierra la otra instancia o el entorno de desarrollo y reintenta.");

                CoreWebView2Environment.GetAvailableBrowserVersionString();
                lock (processLock) { job = new ProcessJob(); }
                var library = Path.Combine(data, "runtime");
                var python = Path.Combine(library, "Scripts", "python.exe");
                var requirements = Path.Combine(root, "requirements.lock");
                var marker = Path.Combine(library, "streamvox-runtime");
                string fingerprint;
                using (var sha = SHA256.Create())
                using (var file = File.OpenRead(requirements))
                    fingerprint = Convert.ToBase64String(sha.ComputeHash(file));

                if (!File.Exists(python) || !File.Exists(marker) || File.ReadAllText(marker) != fingerprint)
                {
                    message.Text = "Preparando los motores de voz. La primera vez se descargan Python y las dependencias en segundo plano.";
                    await Task.Run(delegate {
                        var uv = Path.Combine(root, "uv.exe");
                        RunSetup(uv, "venv --allow-existing --managed-python --python 3.12 " + Quote(library));
                        RunSetup(uv, "pip sync --only-binary :all: --require-hashes --python " + Quote(python) + " " + Quote(requirements));
                        File.WriteAllText(marker, fingerprint);
                    }, closing.Token);
                }

                message.Text = "Iniciando el servicio de voz…";
                var token = Guid.NewGuid().ToString("N");
                service = StartProcess(python, Quote(Path.Combine(root, "service", "streamvox.py")), token);
                for (var attempt = 0; ; attempt++)
                {
                    closing.Token.ThrowIfCancellationRequested();
                    if (service.HasExited || attempt >= 40)
                        throw new InvalidOperationException("El servicio de voz no arrancó. Consulta el registro y vuelve a intentarlo.");
                    if (await Reached(http, "/v1/desktop/ready", token)) break;
                    await Task.Delay(400, closing.Token);
                }
            }

            closing.Token.ThrowIfCancellationRequested();
            browser = new WebView2 { Dock = DockStyle.Fill, Visible = false };
            Controls.Add(browser);
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(data, "webview"));
            await browser.EnsureCoreWebView2Async(environment);
            browser.CoreWebView2.Settings.AreDevToolsEnabled = false;
            browser.CoreWebView2.Settings.AreHostObjectsAllowed = false;
            browser.CoreWebView2.Settings.IsWebMessageEnabled = false;
            browser.CoreWebView2.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs args) {
                Uri target;
                args.Cancel = !TryLocalUri(args.Uri, out target) || !target.AbsolutePath.StartsWith("/app/", StringComparison.Ordinal);
            };
            browser.CoreWebView2.PermissionRequested += OnPermissionRequested;
            // Replace any microphone decision stored by older desktop builds with session consent.
            await browser.CoreWebView2.Profile.SetPermissionStateAsync(
                CoreWebView2PermissionKind.Microphone, Address, CoreWebView2PermissionState.Default);
            browser.CoreWebView2.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs args) {
                args.Handled = true;
                Uri link;
                if (Uri.TryCreate(args.Uri, UriKind.Absolute, out link) && link.Scheme == Uri.UriSchemeHttps)
                    Process.Start(new ProcessStartInfo(link.AbsoluteUri) { UseShellExecute = true });
            };
            browser.CoreWebView2.Navigate(Address + "/app/#studio");
            browser.Visible = true;
            browser.BringToFront();
        }
        catch (Exception error)
        {
            Stop();
            if (closing.IsCancellationRequested || IsDisposed) return;
            if (browser != null) { browser.Dispose(); browser = null; }
            WriteLog(error.ToString());
            message.Text = error is WebView2RuntimeNotFoundException
                ? "Falta Microsoft Edge WebView2. Ejecuta el instalador con conexión y vuelve a abrir StreamVox."
                : error.Message;
            retry.Visible = logs.Visible = true;
        }
    }

    private static bool TryLocalUri(string value, out Uri uri)
    {
        return Uri.TryCreate(value, UriKind.Absolute, out uri) &&
            uri.Scheme == Uri.UriSchemeHttp && uri.Host == "127.0.0.1" && uri.Port == 4783 &&
            uri.UserInfo.Length == 0;
    }

    internal static bool CanRequestMicrophone(string origin, string page, bool userInitiated)
    {
        Uri requester, studio;
        return userInitiated && TryLocalUri(origin, out requester) && TryLocalUri(page, out studio) &&
            studio.AbsolutePath == "/app/" && studio.Fragment == "#studio/voice-lab";
    }

    private void OnPermissionRequested(object sender, CoreWebView2PermissionRequestedEventArgs args)
    {
        var view = (CoreWebView2)sender;
        args.Handled = true;
        args.SavesInProfile = false;
        args.State = CoreWebView2PermissionState.Deny;
        if (args.PermissionKind != CoreWebView2PermissionKind.Microphone ||
            !CanRequestMicrophone(args.Uri, view.Source, args.IsUserInitiated) ||
            service == null || service.HasExited || closing.IsCancellationRequested) return;

        if (microphoneApproved)
        {
            args.State = CoreWebView2PermissionState.Allow;
            return;
        }

        // Show modal UI after WebView2 returns from the event callback.
        var deferral = args.GetDeferral();
        try
        {
            BeginInvoke((Action)delegate {
                using (deferral)
                {
                    if (closing.IsCancellationRequested || service == null || service.HasExited ||
                        !CanRequestMicrophone(args.Uri, view.Source, args.IsUserInitiated)) return;
                    microphoneApproved = MessageBox.Show(this,
                        "¿Permites que Voice Lab use el micrófono durante esta sesión de StreamVox?",
                        "Micrófono de StreamVox", MessageBoxButtons.YesNo, MessageBoxIcon.Question,
                        MessageBoxDefaultButton.Button2) == DialogResult.Yes;
                    if (microphoneApproved && !closing.IsCancellationRequested && service != null &&
                        !service.HasExited && CanRequestMicrophone(args.Uri, view.Source, args.IsUserInitiated))
                        args.State = CoreWebView2PermissionState.Allow;
                }
            });
        }
        catch (InvalidOperationException) { deferral.Dispose(); }
    }

    private async Task<bool> Reached(HttpClient http, string path, string token)
    {
        try
        {
            using (var request = new HttpRequestMessage(HttpMethod.Get, Address + path))
            {
                request.Headers.Add("X-StreamVox", "local");
                if (token != null) request.Headers.Add("X-StreamVox-Desktop", token);
                using (var response = await http.SendAsync(request, closing.Token))
                    return token == null || response.StatusCode == HttpStatusCode.NoContent;
            }
        }
        catch (HttpRequestException) { return false; }
        catch (TaskCanceledException) { return false; }
    }

    private void RunSetup(string path, string arguments)
    {
        using (var process = StartProcess(path, "--no-config " + arguments, null))
        {
            process.WaitForExit();
            if (process.ExitCode != 0)
                throw new InvalidOperationException("No se pudieron preparar los motores de voz. Comprueba Internet y vuelve a intentarlo.");
        }
    }

    private Process StartProcess(string path, string arguments, string token)
    {
        var info = new ProcessStartInfo(path, arguments) {
            WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true
        };
        if (String.IsNullOrWhiteSpace(info.EnvironmentVariables["UV_CACHE_DIR"]))
            info.EnvironmentVariables["UV_CACHE_DIR"] = Path.Combine(data, "uv-cache");
        if (String.IsNullOrWhiteSpace(info.EnvironmentVariables["UV_PYTHON_INSTALL_DIR"]))
            info.EnvironmentVariables["UV_PYTHON_INSTALL_DIR"] = Path.Combine(data, "python");
        info.EnvironmentVariables["UV_NO_MODIFY_PATH"] = "1";
        info.EnvironmentVariables["UV_NO_PROGRESS"] = "1";
        info.EnvironmentVariables["PYTHONUTF8"] = "1";
        info.EnvironmentVariables["PYTHONNOUSERSITE"] = "1";
        if (token != null)
        {
            info.EnvironmentVariables["STREAMVOX_DATA"] = Path.Combine(data, "data");
            info.EnvironmentVariables["STREAMVOX_WEB_DIST"] = Path.Combine(root, "web");
            info.EnvironmentVariables["STREAMVOX_DESKTOP_SESSION"] = token;
        }
        lock (processLock)
        {
            closing.Token.ThrowIfCancellationRequested();
            var process = Process.Start(info);
            try
            {
                job.Add(process);
                process.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e) { WriteLog(e.Data); };
                process.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e) { WriteLog(e.Data); };
                process.BeginOutputReadLine();
                process.BeginErrorReadLine();
                return process;
            }
            catch
            {
                if (!process.HasExited) process.Kill();
                process.Dispose();
                throw;
            }
        }
    }

    private void Stop()
    {
        lock (processLock)
        {
            if (job == null) return;
            job.Dispose();
            job = null;
            if (service != null) { service.Dispose(); service = null; }
        }
    }

    private void WriteLog(string line)
    {
        if (String.IsNullOrEmpty(line)) return;
        lock (logLock)
        {
            try { File.AppendAllText(Path.Combine(data, "launcher.log"), line + Environment.NewLine); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }

    private static string Quote(string path) { return "\"" + path + "\""; }
}
