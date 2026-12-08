using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

// Windows closes all assigned child processes when the launcher releases the job handle.
internal sealed class ProcessJob : IDisposable
{
    private readonly SafeFileHandle handle;

    public ProcessJob()
    {
        handle = CreateJobObject(IntPtr.Zero, null);
        if (handle.IsInvalid) throw new Win32Exception();
        var setup = new ExtendedLimits();
        setup.Basic.Flags = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if (!SetInformationJobObject(handle, 9, ref setup, (uint)Marshal.SizeOf(typeof(ExtendedLimits))))
        {
            var error = new Win32Exception();
            handle.Dispose();
            throw error;
        }
    }

    public Process Start(ProcessStartInfo info, string logPath)
    {
        var inheritance = new SecurityAttributes { Size = Marshal.SizeOf(typeof(SecurityAttributes)), Inherit = true };
        // Open the log with append access so simultaneous writers never overwrite it.
        using (var log = CreateFile(logPath, 4, 7, ref inheritance, 4, 0x80, IntPtr.Zero))
        using (var input = CreateFile("NUL", 0x80000000, 3, ref inheritance, 3, 0x80, IntPtr.Zero))
        {
            if (log.IsInvalid || input.IsInvalid) throw new Win32Exception();
            var startup = new StartupInfo {
                Size = Marshal.SizeOf(typeof(StartupInfo)), Flags = 0x100,
                Input = input.DangerousGetHandle(), Output = log.DangerousGetHandle(), Error = log.DangerousGetHandle()
            };
            var command = new StringBuilder("\"" + info.FileName + "\" " + info.Arguments);
            var variables = info.EnvironmentVariables;
            var entries = variables.Keys.Cast<string>().OrderBy(key => key, StringComparer.OrdinalIgnoreCase)
                .Select(key => key + "=" + variables[key]);
            var environment = Marshal.StringToHGlobalUni(String.Join("\0", entries) + "\0");
            Child child;
            try
            {
                const uint suspendedUnicodeNoWindow = 0x08000404;
                if (!CreateProcess(info.FileName, command, IntPtr.Zero, IntPtr.Zero, true, suspendedUnicodeNoWindow,
                    environment, info.WorkingDirectory, ref startup, out child)) throw new Win32Exception();
            }
            finally { Marshal.FreeHGlobal(environment); }

            Process process = null;
            try
            {
                // A Windows venv launcher can spawn the real Python interpreter immediately.
                if (!AssignProcessToJobObject(handle, child.Process)) throw new Win32Exception();
                process = Process.GetProcessById(child.ProcessId);
                if (ResumeThread(child.Thread) == UInt32.MaxValue) throw new Win32Exception();
                return process;
            }
            catch
            {
                TerminateProcess(child.Process, 1);
                if (process != null) process.Dispose();
                throw;
            }
            finally
            {
                CloseHandle(child.Thread);
                CloseHandle(child.Process);
            }
        }
    }

    public void Dispose() { handle.Dispose(); }

    [StructLayout(LayoutKind.Sequential)]
    private struct BasicLimits
    {
        public long ProcessTime;
        public long JobTime;
        public uint Flags;
        public UIntPtr MinimumWorkingSet;
        public UIntPtr MaximumWorkingSet;
        public uint ActiveProcesses;
        public UIntPtr Affinity;
        public uint Priority;
        public uint Scheduling;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ExtendedLimits
    {
        public BasicLimits Basic;
        public ulong ReadOperations;
        public ulong WriteOperations;
        public ulong OtherOperations;
        public ulong ReadBytes;
        public ulong WriteBytes;
        public ulong OtherBytes;
        public UIntPtr ProcessMemory;
        public UIntPtr JobMemory;
        public UIntPtr PeakProcessMemory;
        public UIntPtr PeakJobMemory;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct SecurityAttributes
    {
        public int Size;
        public IntPtr Descriptor;
        [MarshalAs(UnmanagedType.Bool)] public bool Inherit;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct StartupInfo
    {
        public int Size;
        public IntPtr Reserved, Desktop, Title;
        public int X, Y, Width, Height, Columns, Rows, Fill, Flags;
        public short Show, ReservedSize;
        public IntPtr ReservedBytes, Input, Output, Error;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Child
    {
        public IntPtr Process, Thread;
        public int ProcessId, ThreadId;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle CreateFile(string path, uint access, uint share, ref SecurityAttributes security,
        uint disposition, uint attributes, IntPtr template);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CreateProcess(string path, StringBuilder command, IntPtr processSecurity, IntPtr threadSecurity,
        bool inherit, uint flags, IntPtr environment, string workingDirectory, ref StartupInfo startup, out Child child);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint ResumeThread(IntPtr thread);

    [DllImport("kernel32.dll")]
    private static extern bool TerminateProcess(IntPtr process, uint code);

    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr value);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle CreateJobObject(IntPtr attributes, string name);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetInformationJobObject(SafeFileHandle job, int informationClass, ref ExtendedLimits setup, uint length);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool AssignProcessToJobObject(SafeFileHandle job, IntPtr process);
}
