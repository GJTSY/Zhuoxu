using System.Text.Json;
using System.Text.Json.Serialization;

namespace Zhuoxu.Win32;

public sealed class RectDto
{
    public int Left { get; set; }
    public int Top { get; set; }
    public int Right { get; set; }
    public int Bottom { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }

    public static RectDto From(int left, int top, int width, int height) => new()
    {
        Left = left,
        Top = top,
        Right = left + width,
        Bottom = top + height,
        Width = width,
        Height = height
    };
}

public sealed class MonitorDto
{
    public string Device { get; set; } = "";
    public RectDto Rect { get; set; } = new();
    public RectDto WorkArea { get; set; } = new();
    public bool Primary { get; set; }
    public uint Dpi { get; set; }
    public double Scale { get; set; }
}

public sealed class ViewFlagsDto
{
    public bool AutoArrange { get; set; }
    public bool SnapToGrid { get; set; }
    public int Raw { get; set; }
}

public sealed class SpacingDto
{
    public int X { get; set; }
    public int Y { get; set; }
}

public sealed class ItemDto
{
    public int Index { get; set; }
    public string Name { get; set; } = "";
    public int X { get; set; }
    public int Y { get; set; }
    public int ScreenX { get; set; }
    public int ScreenY { get; set; }
    public string Monitor { get; set; } = "";
}

public sealed class SnapshotDto
{
    public string CapturedAt { get; set; } = DateTimeOffset.Now.ToString("O");
    public RectDto ViewRect { get; set; } = new();
    public RectDto VirtualRect { get; set; } = new();
    public List<MonitorDto> Monitors { get; set; } = new();
    public List<ItemDto> Items { get; set; } = new();
    public int IconSize { get; set; } = 48;
    public SpacingDto Spacing { get; set; } = new() { X = 75, Y = 98 };
    public ViewFlagsDto Flags { get; set; } = new();
}

public sealed class ApplyPositionDto
{
    public int Index { get; set; }
    public int X { get; set; }
    public int Y { get; set; }
}

public sealed class ApplyOptionsDto
{
    public bool SaveViewState { get; set; } = true;
    public bool DryRun { get; set; }
    public bool Fast { get; set; }
}

public sealed class ApplyPositionsParams
{
    public List<ApplyPositionDto> Positions { get; set; } = new();
    public ApplyOptionsDto Options { get; set; } = new();
}

public sealed class ApplyResultDto
{
    public int Moved { get; set; }
    public int Skipped { get; set; }
    public int Failed { get; set; }
    public bool SaveViewState { get; set; }
    public string HelperVersion { get; set; } = "";
    public List<string> Warnings { get; set; } = new();
}

public sealed class BackupParams
{
    public string DestDir { get; set; } = "";
}

public sealed class BackupResultDto
{
    public string BinPath { get; set; } = "";
    public string? RegPath { get; set; }
}

public sealed class RestoreRegistryParams
{
    public string BinPath { get; set; } = "";
}

public sealed class PingResultDto
{
    public string Version { get; set; } = "";
    public int ProtocolVersion { get; set; } = 1;
}

public sealed class ErrorDto
{
    public string Code { get; set; } = "INTERNAL_ERROR";
    public string Message { get; set; } = "";
    public object? Details { get; set; }
}

public sealed class JsonRpcRequest
{
    public JsonElement? Id { get; set; }
    public string? Method { get; set; }
    public JsonElement? Params { get; set; }
}

public sealed class JsonRpcResponse
{
    public JsonElement? Id { get; set; }
    public bool Ok { get; set; }
    public object? Data { get; set; }
    public ErrorDto? Error { get; set; }
}

public static class JsonDefaults
{
    public static readonly JsonSerializerOptions Options = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = false,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };
}
