using var cts = new CancellationTokenSource();
Console.CancelKeyPress += (_, e) => { e.Cancel = true; cts.Cancel(); };
return await Nbx.Cli.RunAsync(args, Console.Out, Console.Error, Environment.GetEnvironmentVariable, null, cts.Token);
