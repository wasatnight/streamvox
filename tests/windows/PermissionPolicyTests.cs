using System;

internal static class PermissionPolicyTests
{
    private const string Origin = "http://127.0.0.1:4783/";
    private const string VoiceLab = Origin + "app/#studio/voice-lab";

    private static void Check(bool expected, string origin, string page, bool gesture)
    {
        if (Studio.CanRequestMicrophone(origin, page, gesture) != expected)
            throw new InvalidOperationException("Unexpected microphone policy decision.");
    }

    public static void Main()
    {
        Check(true, Origin, VoiceLab, true);
        Check(false, Origin, VoiceLab, false);
        Check(false, Origin, Origin + "app/#studio", true);
        Check(false, Origin, Origin + "app/replaced/#studio/voice-lab", true);
        Check(false, "http://localhost:4783/", VoiceLab, true);
        Check(false, "http://127.0.0.1:5173/", VoiceLab, true);
        Check(false, "https://127.0.0.1:4783/", VoiceLab, true);
        Check(false, "http://127.0.0.1:4783@external.example/", VoiceLab, true);
        Check(false, Origin, "about:blank", true);
        Check(false, null, VoiceLab, true);
        Console.WriteLine("10 microphone permission policy checks passed.");
    }
}
