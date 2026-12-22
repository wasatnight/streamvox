using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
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

[assembly: AssemblyTitle("StreamVox by VoxTexto - Beta de prueba")]
[assembly: AssemblyProduct("StreamVox by VoxTexto - Beta de prueba")]
[assembly: AssemblyCompany("VoxTexto")]
[assembly: AssemblyVersion("0.2.0.801")]
[assembly: AssemblyFileVersion("0.2.0.801")]
[assembly: AssemblyInformationalVersion("0.2.0-beta.8.1")]

internal sealed class Studio : Form
{
    private const string Address = LocalService.Address;
    private const string InstanceName = @"Local\StreamVox-VoicePreview";
    private const string WindowTitle = "StreamVox by VoxTexto - Beta de prueba";
    private const string StartupLog = "desktop-startup.log";
    private const string ServiceLog = "launcher.log";
    private const int DwmCaptionColor = 35;
    private const int DwmTextColor = 36;
    private const int DwmDefaultColor = -1;
    private static readonly Color WindowBackground = Color.FromArgb(11, 10, 14);
    private readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    private readonly string data;
    private readonly Label message = new Label { AutoSize = true, ForeColor = Color.White, MaximumSize = new Size(560, 0) };
    private readonly Label heading = new Label { Text = WindowTitle, AutoSize = true };
    private readonly Button retry = new Button { AutoSize = true, Visible = false };
    private readonly Button recover = new Button { AutoSize = true, Visible = false };
    private readonly Button logs = new Button { AutoSize = true, Visible = false };
    private readonly FlowLayoutPanel progress = new FlowLayoutPanel { Dock = DockStyle.Fill, AutoScroll = true, WrapContents = false,
        FlowDirection = FlowDirection.TopDown, Padding = new Padding(24) };
    private readonly CancellationTokenSource closing = new CancellationTokenSource();
    private readonly object processLock = new object();
    private readonly object logLock = new object();
    private ProcessJob job;
    private Process service;
    private WebView2 browser;
    private bool microphoneApproved;
    private bool starting;

    [STAThread]
    private static void Main()
    {
        bool first;
        bool newFocus;
        using (var focus = new EventWaitHandle(false, EventResetMode.AutoReset, InstanceName + "-focus", out newFocus))
        using (var instance = new Mutex(false, InstanceName))
        {
            try { first = instance.WaitOne(0); }
            catch (AbandonedMutexException) { first = true; }
            if (!first)
            {
                if (!newFocus) focus.Set();
                else if (!FocusLegacyWindow())
                    MessageBox.Show(Copy("StreamVox ya está abierto.", "StreamVox is already open."), "StreamVox");
                return;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var studio = new Studio())
            {
                RegisteredWaitHandle signal = null;
                studio.Shown += delegate {
                    signal = ThreadPool.RegisterWaitForSingleObject(focus, delegate {
                        try { studio.BeginInvoke((Action)studio.FocusWindow); }
                        catch (InvalidOperationException) { }
                    }, null, Timeout.Infinite, false);
                };
                try { Application.Run(studio); }
                finally
                {
                    if (signal != null) signal.Unregister(null);
                    instance.ReleaseMutex();
                }
            }
        }
    }

    private static string Copy(string es, string en) { return CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "es" ? es : en; }

    private void FocusWindow()
    {
        if (IsDisposed || closing.IsCancellationRequested) return;
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
        if (Form.ActiveForm != this) FlashWindow(Handle, true);
    }

    private static bool FocusLegacyWindow()
    {
        foreach (var candidate in Process.GetProcessesByName("StreamVoxPreview"))
        {
            using (candidate)
            {
                try
                {
                    if (candidate.MainWindowTitle != WindowTitle || !String.Equals(candidate.MainModule.FileName,
                        Application.ExecutablePath, StringComparison.OrdinalIgnoreCase)) continue;
                    ShowWindowAsync(candidate.MainWindowHandle, 9);
                    if (!SetForegroundWindow(candidate.MainWindowHandle)) FlashWindow(candidate.MainWindowHandle, true);
                    return true;
                }
                catch (System.ComponentModel.Win32Exception) { }
                catch (InvalidOperationException) { }
            }
        }
        return false;
    }

    public Studio() : this(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StreamVox-VoicePreview")) { }

    internal Studio(string dataDirectory)
    {
        data = dataDirectory;
        Text = WindowTitle;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1260, 820);
        MinimumSize = new Size(380, 580);
        BackColor = WindowBackground;
        heading.Font = new Font("Segoe UI", 22, FontStyle.Bold);
        message.Font = new Font("Segoe UI", 12);
        message.Margin = new Padding(3, 10, 3, 18);
        retry.Text = Copy("Reintentar", "Retry");
        recover.Text = Copy("Cerrar servicio local y reintentar", "Close local service and retry");
        logs.Text = Copy("Abrir registro", "Open log");
        FormatProgress();
        progress.Controls.AddRange(new Control[] { heading, message, recover, retry, logs });
        progress.Resize += delegate { message.MaximumSize = new Size(Math.Max(250, Math.Min(progress.ClientSize.Width - 55, 600)), 0); };
        Controls.Add(progress);
        Shown += async delegate { await Start(); };
        retry.Click += async delegate { await Start(); };
        recover.Click += async delegate { await Start(true); };
        logs.Click += delegate { OpenLogs(); };
        FormClosing += delegate {
            closing.Cancel();
            StopStudio();
        };
    }

    private void OpenLogs()
    {
        try
        {
            var file = Path.Combine(data, StartupLog);
            if (!File.Exists(file)) file = Path.Combine(data, ServiceLog);
            if (File.Exists(file)) Process.Start("explorer.exe", "/select," + Quote(file));
            else if (Directory.Exists(data)) Process.Start("explorer.exe", Quote(data));
        }
        catch (Win32Exception error)
        {
            MessageBox.Show(this, data + Environment.NewLine + error.Message, logs.Text);
        }
    }

    private void FormatProgress()
    {
        if (progress == null) return;
        bool highContrast = SystemInformation.HighContrast;
        progress.BackColor = highContrast ? SystemColors.Window : WindowBackground;
        heading.ForeColor = message.ForeColor = highContrast ? SystemColors.WindowText : Color.FromArgb(252, 242, 255);
        foreach (var button in new[] { recover, retry, logs })
        {
            bool primary = button != logs;
            button.FlatStyle = highContrast ? FlatStyle.Standard : FlatStyle.Flat;
            button.UseVisualStyleBackColor = highContrast;
            button.BackColor = highContrast ? SystemColors.Control : primary ? Color.FromArgb(240, 155, 217) : Color.FromArgb(40, 35, 47);
            button.ForeColor = highContrast ? SystemColors.ControlText : primary ? Color.FromArgb(38, 15, 48) : Color.FromArgb(252, 242, 255);
            button.FlatAppearance.BorderColor = Color.FromArgb(121, 103, 134);
            button.Padding = new Padding(12, 5, 12, 5);
            button.Margin = new Padding(3, 2, 3, 7);
            button.MinimumSize = new Size(135, 39);
        }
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
        FormatProgress();
    }

    private void ApplyCaptionColors(bool active)
    {
        if (!IsHandleCreated) return;

        int background = DwmDefaultColor;
        int foreground = DwmDefaultColor;
        if (!SystemInformation.HighContrast)
        {
            background = ColorTranslator.ToWin32(active ? Color.FromArgb(40, 35, 47) : WindowBackground);
            foreground = ColorTranslator.ToWin32(active ? Color.FromArgb(252, 242, 255) : Color.FromArgb(224, 212, 232));
        }

        // Windows versions without caption color support retain the system colors.
        if (DwmSetWindowAttribute(Handle, DwmCaptionColor, ref background, sizeof(int)) >= 0)
            DwmSetWindowAttribute(Handle, DwmTextColor, ref foreground, sizeof(int));
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
    [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern bool FlashWindow(IntPtr window, bool invert);

    private async Task Start(bool replaceDevelopment = false)
    {
        if (starting || closing.IsCancellationRequested) return;
        starting = true;
        retry.Visible = logs.Visible = recover.Visible = false;
        heading.Text = WindowTitle;
        message.Text = Copy("Iniciando StreamVox…", "Starting StreamVox…");
        try
        {
            Directory.CreateDirectory(data);
            WriteLog("START: Desktop launcher initialized (" + Application.ProductVersion + ")");
            using (var http = new HttpClient(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false }))
            {
                http.Timeout = TimeSpan.FromSeconds(1);
                http.MaxResponseContentBufferSize = 8192;
                http.DefaultRequestHeaders.ConnectionClose = true;
                WriteLog("STEP 1: Checking local port");
                if (!await EnsureLocalPort(http, replaceDevelopment)) return;

                WriteLog("STEP 2: Checking WebView2 runtime");
                CoreWebView2Environment.GetAvailableBrowserVersionString();
                WriteLog("STEP 3: Creating Windows Job Object");
                lock (processLock) { job = new ProcessJob(); }
                var library = Path.Combine(data, "runtime");
                var python = Path.Combine(library, "Scripts", "python.exe");
                var requirements = Path.Combine(root, "requirements.lock");
                var marker = Path.Combine(library, "streamvox-runtime");
                WriteLog("STEP 4: Validating Python runtime");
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
                WriteLog("STEP 5: Starting Python backend");
                service = StartProcess(python, Quote(Path.Combine(root, "service", "streamvox.py")), token);
                for (var attempt = 0; ; attempt++)
                {
                    closing.Token.ThrowIfCancellationRequested();
                    if (service.HasExited || attempt >= 40)
                    {
                        bool exited = service.HasExited;
                        if (exited) WriteLog("Python backend exited with code " + service.ExitCode + ".");
                        else WriteLog("Python backend did not answer the authenticated readiness check in time.");
                        if (exited && !LocalService.PortAvailable())
                        {
                            Stop();
                            if (!await EnsureLocalPort(http, false)) return;
                        }
                        throw new InvalidOperationException("El servicio de voz no arrancó. Consulta el registro y vuelve a intentarlo.");
                    }
                    if (await Reached(http, "/v1/desktop/ready", token)) break;
                    await Task.Delay(400, closing.Token);
                }
                WriteLog("STEP 6: Backend ready");
            }

            closing.Token.ThrowIfCancellationRequested();
            browser = new WebView2 { Dock = DockStyle.Fill, Visible = false };
            Controls.Add(browser);
            WriteLog("STEP 7: Creating WebView2 environment");
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(data, "webview"));
            closing.Token.ThrowIfCancellationRequested();
            WriteLog("STEP 8: Initializing WebView2");
            await browser.EnsureCoreWebView2Async(environment);
            closing.Token.ThrowIfCancellationRequested();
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
            WriteLog("STEP 9: Navigating to Studio");
            await LoadStudio(browser.CoreWebView2);
            browser.Visible = true;
            browser.BringToFront();
            WriteLog("SUCCESS: Studio initialized");
        }
        catch (Exception error)
        {
            if (!closing.IsCancellationRequested) WriteLog(error.ToString());
            StopStudio();
            if (closing.IsCancellationRequested || IsDisposed) return;
            heading.Text = Copy("StreamVox necesita atención", "StreamVox needs attention");
            message.Text = error is WebView2RuntimeNotFoundException
                ? Copy("Falta Microsoft Edge WebView2 Runtime. Instálalo desde la página de Microsoft y vuelve a abrir StreamVox.",
                       "Microsoft Edge WebView2 Runtime is missing. Install it from Microsoft and reopen StreamVox.")
                  + Environment.NewLine + "https://developer.microsoft.com/en-us/microsoft-edge/webview2/consumer"
                : error.Message;
            retry.Visible = logs.Visible = true;
        }
        finally { starting = false; }
    }

    private async Task LoadStudio(CoreWebView2 view)
    {
        var loaded = new TaskCompletionSource<CoreWebView2NavigationCompletedEventArgs>(TaskCreationOptions.RunContinuationsAsynchronously);
        EventHandler<CoreWebView2NavigationCompletedEventArgs> complete = (sender, args) => loaded.TrySetResult(args);
        view.NavigationCompleted += complete;
        try
        {
            view.Navigate(Address + "/app/#studio");
            await Task.WhenAny(loaded.Task, Task.Delay(TimeSpan.FromSeconds(20), closing.Token));
            closing.Token.ThrowIfCancellationRequested();
            if (!loaded.Task.IsCompleted)
                throw new TimeoutException(Copy("WebView2 tardó demasiado en cargar el estudio.", "WebView2 timed out while loading the studio."));
            var result = await loaded.Task;
            if (!result.IsSuccess || result.HttpStatusCode < 200 || result.HttpStatusCode >= 300)
                throw new InvalidOperationException(Copy("WebView2 no pudo cargar el estudio", "WebView2 could not load the studio") +
                    " (" + result.WebErrorStatus + ", HTTP " + result.HttpStatusCode + ").");
        }
        finally { view.NavigationCompleted -= complete; }
    }

    private async Task<bool> EnsureLocalPort(HttpClient http, bool replaceDevelopment)
    {
        if (LocalService.PortAvailable()) return true;
        var existing = await LocalService.Identify(http, data, closing.Token);
        if (existing != null && (existing.IsOrphan || existing.Development && replaceDevelopment))
        {
            message.Text = Copy("Cerrando el servicio anterior de StreamVox…", "Closing the previous StreamVox service…");
            var result = await existing.RequestShutdown(http, closing.Token);
            if (result == HttpStatusCode.NoContent)
            {
                for (var attempt = 0; attempt < 30; attempt++)
                {
                    if (LocalService.PortAvailable()) return true;
                    await Task.Delay(200, closing.Token);
                }
            }
            ShowPortConflict(existing, result == HttpStatusCode.Conflict
                ? Copy("El estudio de desarrollo tiene una conexión o un trabajo en curso. Detén esa actividad y reintenta.",
                    "The development studio has an active connection or job. Stop that activity and retry.")
                : Copy("El servicio anterior todavía no liberó el puerto 4793. Espera un momento y reintenta.",
                    "The previous service has not released port 4793 yet. Wait a moment and retry."));
            return false;
        }
        if (LocalService.PortAvailable()) return true;
        ShowPortConflict(existing, existing == null
            ? Copy("Otra aplicación o una versión anterior sin verificación usa el puerto 4793. Ciérrala desde su ventana y pulsa Reintentar. StreamVox necesita ese puerto para conservar los enlaces de OBS y Twitch.",
                "Another app or an older unverified version is using port 4793. Close it from its window and select Retry. StreamVox keeps this port for OBS and Twitch links.")
            : existing.Development
                ? Copy("El estudio de desarrollo de StreamVox está abierto. Puedes cerrar su servicio local desde aquí y continuar.",
                    "The StreamVox development studio is open. You can close its local service here and continue.")
                : Copy("El servicio pertenece a otra sesión activa de StreamVox. Cierra esa ventana y vuelve a intentarlo.",
                    "The service belongs to another active StreamVox session. Close that window and retry."));
        return false;
    }

    private void ShowPortConflict(LocalService existing, string detail)
    {
        WriteLog(existing == null ? "Port 4793 occupied by an unverified process." :
            existing.Development ? "Port 4793 occupied by the verified development service." :
            "Port 4793 occupied by a verified desktop service.");
        heading.Text = Copy("El puerto 4793 está ocupado", "Port 4793 is in use");
        message.Text = detail;
        recover.Visible = existing != null && existing.Development;
        retry.Visible = logs.Visible = true;
    }

    private static bool TryLocalUri(string value, out Uri uri)
    {
        return Uri.TryCreate(value, UriKind.Absolute, out uri) &&
            uri.Scheme == Uri.UriSchemeHttp && uri.Host == "127.0.0.1" && uri.Port == LocalService.Port &&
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
                    return response.StatusCode == HttpStatusCode.NoContent;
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
            {
                WriteLog("Runtime setup exited with code " + process.ExitCode + ". See " + ServiceLog + ".");
                throw new InvalidOperationException("No se pudieron preparar los motores de voz. Comprueba Internet y vuelve a intentarlo.");
            }
        }
    }

    private Process StartProcess(string path, string arguments, string token)
    {
        var info = new ProcessStartInfo(path, arguments) { WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true };
        if (String.IsNullOrWhiteSpace(info.EnvironmentVariables["UV_CACHE_DIR"]))
            info.EnvironmentVariables["UV_CACHE_DIR"] = Path.Combine(data, "uv-cache");
        if (String.IsNullOrWhiteSpace(info.EnvironmentVariables["UV_PYTHON_INSTALL_DIR"]))
            info.EnvironmentVariables["UV_PYTHON_INSTALL_DIR"] = Path.Combine(data, "python");
        info.EnvironmentVariables["UV_NO_MODIFY_PATH"] = "1";
        info.EnvironmentVariables["UV_NO_PROGRESS"] = "1";
        info.EnvironmentVariables["PYTHONUTF8"] = "1";
        info.EnvironmentVariables["PYTHONUNBUFFERED"] = "1";
        info.EnvironmentVariables["PYTHONNOUSERSITE"] = "1";
        info.EnvironmentVariables.Remove("PYTHONHOME");
        info.EnvironmentVariables.Remove("PYTHONPATH");
        info.EnvironmentVariables.Remove("VIRTUAL_ENV");
        if (token != null)
        {
            info.EnvironmentVariables["STREAMVOX_DATA"] = Path.Combine(data, "data");
            info.EnvironmentVariables["STREAMVOX_WEB_DIST"] = Path.Combine(root, "web");
            info.EnvironmentVariables["STREAMVOX_DESKTOP_SESSION"] = token;
            info.EnvironmentVariables["STREAMVOX_DESKTOP_STATE"] = data;
            using (var owner = Process.GetCurrentProcess())
                info.EnvironmentVariables["STREAMVOX_DESKTOP_OWNER"] = owner.Id.ToString(CultureInfo.InvariantCulture);
        }
        lock (processLock)
        {
            closing.Token.ThrowIfCancellationRequested();
            return job.Start(info, Path.Combine(data, ServiceLog));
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

    private void StopStudio()
    {
        try
        {
            if (browser != null)
            {
                Controls.Remove(browser);
                browser.Dispose();
                browser = null;
            }
            RequestGracefulExit();
        }
        finally { Stop(); }
    }

    private void RequestGracefulExit()
    {
        if (service == null || service.HasExited) return;
        try
        {
            int pid;
            using (var process = Process.GetCurrentProcess()) pid = process.Id;
            bool requested = Task.Run(async delegate {
                using (var http = new HttpClient(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false }))
                using (var timeout = new CancellationTokenSource(900))
                {
                    http.MaxResponseContentBufferSize = 8192;
                    http.DefaultRequestHeaders.ConnectionClose = true;
                    var existing = await LocalService.Identify(http, data, timeout.Token);
                    if (existing == null || existing.Development || existing.Owner != pid)
                    {
                        WriteLog("Desktop service could not be verified for graceful shutdown.");
                        return false;
                    }
                    var response = await existing.RequestShutdown(http, timeout.Token);
                    if (response != HttpStatusCode.NoContent) WriteLog("Desktop shutdown HTTP status: " + (int)response);
                    return response == HttpStatusCode.NoContent;
                }
            }).GetAwaiter().GetResult();
            if (requested && !service.WaitForExit(4000)) WriteLog("Desktop service did not exit within the grace period.");
        }
        catch (HttpRequestException) { WriteLog("Desktop service did not respond to the shutdown request."); }
        catch (TaskCanceledException) { WriteLog("Desktop service shutdown request timed out."); }
    }

    private void WriteLog(string line)
    {
        if (String.IsNullOrEmpty(line)) return;
        lock (logLock)
        {
            try { File.AppendAllText(Path.Combine(data, StartupLog), DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + " | " + line + Environment.NewLine); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }

    private static string Quote(string path) { return "\"" + path + "\""; }
}
