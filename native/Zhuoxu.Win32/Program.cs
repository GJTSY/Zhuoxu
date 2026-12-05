using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

namespace Zhuoxu.Win32;

internal static class Program
{
    [STAThread]
    public static int Main(string[] args)
    {
        DesktopSession.EnablePerMonitorDpiAwareness();

        var stdout = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false))
        {
            AutoFlush = true
        };
        var stderr = new StreamWriter(Console.OpenStandardError(), new UTF8Encoding(false))
        {
            AutoFlush = true
        };
        Console.SetOut(stdout);
        Console.SetError(stderr);

        if (args.Contains("--version", StringComparer.OrdinalIgnoreCase))
        {
            stdout.WriteLine(GetVersion());
            return 0;
        }

        if (args.Contains("--help", StringComparer.OrdinalIgnoreCase))
        {
            stdout.WriteLine("Zhuoxu.Win32 --serve | --self-test | --version");
            return 0;
        }

        if (args.Contains("--self-test", StringComparer.OrdinalIgnoreCase))
        {
            return SelfTest(stdout);
        }

        using var stdin = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        return Serve(stdin, stdout, stderr);
    }

    private static string GetVersion() =>
        typeof(DesktopSession).Assembly.GetName().Version?.ToString(3) ?? "0.1.0";

    private static int SelfTest(TextWriter stdout)
    {
        var session = new DesktopSession();
        try
        {
            var state = session.GetState();
            var summary = new
            {
                ok = true,
                helperVersion = session.Version,
                items = state.Items.Count,
                monitors = state.Monitors.Count,
                virtualRect = state.VirtualRect,
                viewRect = state.ViewRect,
                spacing = state.Spacing,
                flags = state.Flags
            };
            stdout.WriteLine(JsonSerializer.Serialize(summary, JsonDefaults.Options));
            return 0;
        }
        catch (Exception exception)
        {
            stdout.WriteLine(JsonSerializer.Serialize(
                new { ok = false, error = ToError(exception) },
                JsonDefaults.Options));
            return 1;
        }
    }

    private static int Serve(TextReader stdin, TextWriter stdout, TextWriter stderr)
    {
        var session = new DesktopSession();
        stderr.WriteLine($"[zhuoxu] helper {session.Version} ready");

        while (true)
        {
            string? line = stdin.ReadLine();
            if (line is null) break;
            if (string.IsNullOrWhiteSpace(line)) continue;

            JsonRpcRequest? request = null;
            try
            {
                request = JsonSerializer.Deserialize<JsonRpcRequest>(line, JsonDefaults.Options);
                if (request is null || string.IsNullOrWhiteSpace(request.Method))
                {
                    throw new JsonException("request.method is required");
                }

                if (string.Equals(request.Method, "shutdown", StringComparison.OrdinalIgnoreCase))
                {
                    WriteResponse(stdout, new JsonRpcResponse
                    {
                        Id = request.Id,
                        Ok = true,
                        Data = new { shutdown = true }
                    });
                    break;
                }

                object? data = Dispatch(session, request);
                WriteResponse(stdout, new JsonRpcResponse
                {
                    Id = request.Id,
                    Ok = true,
                    Data = data
                });
            }
            catch (Exception exception)
            {
                WriteResponse(stdout, new JsonRpcResponse
                {
                    Id = request?.Id,
                    Ok = false,
                    Error = ToError(exception)
                });
            }
        }

        return 0;
    }

    private static object? Dispatch(DesktopSession session, JsonRpcRequest request)
    {
        string method = request.Method!.Trim().ToLowerInvariant();
        switch (method)
        {
            case "getstate":
                return session.GetState();

            case "applypositions":
            {
                var parameters = request.Params?.Deserialize<ApplyPositionsParams>(JsonDefaults.Options)
                    ?? new ApplyPositionsParams();
                return session.ApplyPositions(parameters.Positions ?? new List<ApplyPositionDto>(), parameters.Options ?? new ApplyOptionsDto());
            }

            case "saveviewstate":
                session.SaveViewState();
                return new { saveViewState = true };

            case "backupregistry":
            {
                var parameters = request.Params?.Deserialize<BackupParams>(JsonDefaults.Options)
                    ?? throw new ArgumentException("params.destDir is required");
                if (string.IsNullOrWhiteSpace(parameters.DestDir))
                {
                    throw new ArgumentException("params.destDir is required");
                }
                return session.BackupRegistry(parameters.DestDir);
            }

            case "restoreregistry":
            {
                var parameters = request.Params?.Deserialize<RestoreRegistryParams>(JsonDefaults.Options)
                    ?? throw new ArgumentException("params.binPath is required");
                if (string.IsNullOrWhiteSpace(parameters.BinPath))
                {
                    throw new ArgumentException("params.binPath is required");
                }
                session.RestoreRegistry(parameters.BinPath);
                return new { restored = true };
            }

            case "ping":
                return session.Ping();

            default:
                throw new InvalidOperationException($"METHOD_NOT_FOUND: {request.Method}");
        }
    }

    private static void WriteResponse(TextWriter stdout, JsonRpcResponse response)
    {
        stdout.WriteLine(JsonSerializer.Serialize(response, JsonDefaults.Options));
        stdout.Flush();
    }

    private static ErrorDto ToError(Exception exception)
    {
        string message = exception.Message;
        if (message.Contains("DESKTOP_LISTVIEW_NOT_FOUND", StringComparison.Ordinal))
        {
            return new ErrorDto { Code = "DESKTOP_LISTVIEW_NOT_FOUND", Message = message };
        }
        if (message.Contains("NOT_EXPLORER", StringComparison.Ordinal) ||
            message.Contains("EXPLORER_NOT_FOUND", StringComparison.Ordinal))
        {
            return new ErrorDto { Code = "DESKTOP_ACCESS_DENIED", Message = message };
        }
        if (message.Contains("REGISTRY_VALUE_NOT_FOUND", StringComparison.Ordinal))
        {
            return new ErrorDto { Code = "REGISTRY_VALUE_NOT_FOUND", Message = message };
        }
        if (exception is Win32Exception win32)
        {
            return new ErrorDto
            {
                Code = "DESKTOP_ACCESS_DENIED",
                Message = message,
                Details = win32.NativeErrorCode
            };
        }
        if (exception is COMException com)
        {
            return new ErrorDto
            {
                Code = "SAVE_VIEW_STATE_FAILED",
                Message = message,
                Details = com.HResult
            };
        }
        return new ErrorDto
        {
            Code = "INTERNAL_ERROR",
            Message = message,
            Details = exception.GetType().FullName
        };
    }
}
