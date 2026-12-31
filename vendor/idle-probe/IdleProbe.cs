using System;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;

/// <summary>
/// Tiny Windows helper that reports how long the current session has had no
/// keyboard or mouse input. Prints "READY" once, then "IDLE &lt;ms&gt;" lines.
/// Exits when stdin closes, so the parent plugin can stop it cleanly.
/// </summary>
internal static class IdleProbe
{
    [StructLayout(LayoutKind.Sequential)]
    private struct LASTINPUTINFO
    {
        public uint cbSize;
        public uint dwTime;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);

    [DllImport("kernel32.dll")]
    private static extern uint GetTickCount();

    private static int Main(string[] args)
    {
        int intervalMs = 1000;
        if (args.Length > 0)
        {
            int parsed;
            if (int.TryParse(args[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out parsed)
                && parsed >= 250 && parsed <= 60000)
            {
                intervalMs = parsed;
            }
        }

        Thread stdinThread = new Thread(() =>
        {
            try
            {
                while (Console.In.ReadLine() != null) { }
            }
            catch { }
            Environment.Exit(0);
        });
        stdinThread.IsBackground = true;
        stdinThread.Start();

        Console.WriteLine("READY");
        Console.Out.Flush();

        LASTINPUTINFO info = new LASTINPUTINFO();
        info.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
        while (true)
        {
            if (!GetLastInputInfo(ref info))
            {
                Console.WriteLine("ERR " + Marshal.GetLastWin32Error().ToString(CultureInfo.InvariantCulture));
            }
            else
            {
                uint idle = unchecked(GetTickCount() - info.dwTime);
                Console.WriteLine("IDLE " + idle.ToString(CultureInfo.InvariantCulture));
            }
            Console.Out.Flush();
            Thread.Sleep(intervalMs);
        }
    }
}
