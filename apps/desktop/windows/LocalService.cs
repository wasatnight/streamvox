using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

internal sealed class LocalService
{
    internal const int Port = 4783;
    internal const string Address = "http://127.0.0.1:4783";
    private readonly string token;
    internal readonly bool Development;
    internal readonly int Owner;

    private LocalService(string secret, bool development, int owner)
    {
        token = secret;
        Development = development;
        Owner = owner;
    }

    internal static bool PortAvailable(int port = Port)
    {
        var listener = new TcpListener(IPAddress.Loopback, port);
        try { listener.ExclusiveAddressUse = true; listener.Start(); return true; }
        catch (SocketException) { return false; }
        finally { listener.Stop(); }
    }

    internal bool IsOrphan
    {
        get
        {
            if (Development || Owner < 1) return false;
            try { using (var process = Process.GetProcessById(Owner)) return process.HasExited; }
            catch (ArgumentException) { return true; }
            catch (System.ComponentModel.Win32Exception) { return false; }
        }
    }

    internal static async Task<LocalService> Identify(HttpClient http, string data, CancellationToken cancellation, string address = Address)
    {
        var path = Path.Combine(data, "service-instance");
        string[] lines;
        try
        {
            if (new FileInfo(path).Length > 256) return null;
            lines = File.ReadAllLines(path, Encoding.ASCII);
        }
        catch (IOException) { return null; }
        catch (UnauthorizedAccessException) { return null; }
        int owner;
        if (lines.Length != 3 || !Regex.IsMatch(lines[0], @"\A[0-9a-f]{64}\z") ||
            !Int32.TryParse(lines[2], out owner) || !(lines[1] == "desktop" && owner > 0 || lines[1] == "development" && owner == 0))
            return null;

        string challenge = Guid.NewGuid().ToString("N");
        using (var request = new HttpRequestMessage(HttpMethod.Get, address + "/v1/local-instance?challenge=" + challenge))
        {
            request.Headers.Add("X-StreamVox", "local");
            try
            {
                using (var response = await http.SendAsync(request, cancellation))
                {
                    if (!response.IsSuccessStatusCode) return null;
                    string expected;
                    using (var hash = new HMACSHA256(Encoding.ASCII.GetBytes(lines[0])))
                        expected = BitConverter.ToString(hash.ComputeHash(Encoding.ASCII.GetBytes(challenge + ":" + lines[1] + ":" + owner)))
                            .Replace("-", "").ToLowerInvariant();
                    return String.Equals(expected, await response.Content.ReadAsStringAsync(), StringComparison.Ordinal)
                        ? new LocalService(lines[0], lines[1] == "development", owner) : null;
                }
            }
            catch (HttpRequestException) { return null; }
            catch (TaskCanceledException) { return null; }
        }
    }

    internal async Task<HttpStatusCode> RequestShutdown(HttpClient http, CancellationToken cancellation, string address = Address)
    {
        using (var request = new HttpRequestMessage(HttpMethod.Post, address + "/v1/local-instance/shutdown"))
        {
            request.Headers.Add("X-StreamVox", "local");
            request.Headers.Add("X-StreamVox-Instance", token);
            request.Content = new ByteArrayContent(new byte[0]);
            using (var response = await http.SendAsync(request, cancellation)) return response.StatusCode;
        }
    }
}
