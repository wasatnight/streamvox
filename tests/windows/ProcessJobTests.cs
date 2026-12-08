using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Threading;

internal static class ProcessJobTests
{
    private static int Main(string[] args)
    {
        string executable = Assembly.GetExecutingAssembly().Location;
        if (args.Length != 0)
        {
            if (args[0] == "parent")
            {
                using (var child = Process.Start(new ProcessStartInfo(executable, "child") {
                    UseShellExecute = false, CreateNoWindow = true
                }))
                    File.WriteAllText(args[1], child.Id.ToString());
                Console.WriteLine("test process assigned before it started");
            }
            Thread.Sleep(30000);
            return 0;
        }

        var foreign = new TcpListener(IPAddress.Loopback, 0);
        foreign.Start();
        var port = ((IPEndPoint)foreign.LocalEndpoint).Port;
        if (LocalService.PortAvailable(port)) throw new Exception("External listener missed");
        foreign.Stop();
        if (!LocalService.PortAvailable(port)) throw new Exception("Free port reported busy");

        string directory = Path.Combine(Path.GetTempPath(), "streamvox-job-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(directory);
        string pidFile = Path.Combine(directory, "child-id");
        string log = Path.Combine(directory, "test.log");
        Process parent = null;
        Process descendant = null;
        try
        {
            using (var ownsTree = new ProcessJob())
            {
                parent = ownsTree.Start(new ProcessStartInfo(executable, "parent \"" + pidFile + "\"") {
                    WorkingDirectory = directory, UseShellExecute = false
                }, log);
                var timeout = Stopwatch.StartNew();
                int pid = 0;
                while (timeout.ElapsedMilliseconds < 5000)
                {
                    if (File.Exists(pidFile))
                    {
                        try { if (Int32.TryParse(File.ReadAllText(pidFile), out pid)) break; }
                        catch (IOException) { }
                    }
                    Thread.Sleep(20);
                }
                if (pid == 0) throw new Exception("Descendant did not start");
                descendant = Process.GetProcessById(pid);
            }
            if (!parent.WaitForExit(5000) || !descendant.WaitForExit(5000))
                throw new Exception("A process survived the job");
            if (!File.ReadAllText(log).Contains("test process assigned"))
                throw new Exception("Child output did not reach the log");
            Console.WriteLine("2 port checks, process tree shutdown, and child log passed");
            return 0;
        }
        finally
        {
            if (parent != null) parent.Dispose();
            if (descendant != null) descendant.Dispose();
            File.Delete(pidFile);
            File.Delete(log);
            Directory.Delete(directory);
        }
    }
}
