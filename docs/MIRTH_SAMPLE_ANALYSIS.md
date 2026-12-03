# Analysis of real Mirth 4.5 exports

Source: 64 channel exports supplied by the product owner (folder `Sample/`, kept out of git because the files contain credentials and server addresses). Only the structure of the channels was read. No host name, path or credential was used.

## What the channels look like

| Feature | Count |
|---|---|
| Channels | 64 (Mirth 4.5.0 format) |
| Source connectors | Channel Reader 33, File/SFTP/FTP 22, JavaScript Reader 6, TCP 2, HTTP 1 |
| Destination connectors | Channel Writer 220, JavaScript Writer 24, File/SFTP/FTP 26, HTTP 2, TCP 1 |
| Message types in or out | XML (most), EDI/X12, HL7 v2, JSON, delimited, raw |
| Channels whose scripts read messages as XML (`msg['ISA']['ISA.06']['ISA.06.1']`) | 53 |
| Channels with Message Builder or Mapper steps, Rule Builder filters | most of the EDI and cXML ones |

How the estate is built: small channels chained with Channel Writers. 53 Channel Writers have no fixed target and a script calls `router.routeMessage(name, data)`. Shared logic sits in four code-template libraries (about 58 functions: API URLs, database look-ups, date and string helpers, EDI helpers). Settings such as hosts and paths come from a Java properties object loaded when a channel is deployed.

## What NexBridge does with them now

Dry-run import of all 64 files together (no channel is created):

| | Before | Now |
|---|---|---|
| Channels with something that cannot be converted | 64 | 6 (JavaScript Reader sources) |
| Scripts switched off | 48 | 14 |
| Scripts imported switched on, unchanged (not yet run against real messages from these systems) | 0 | all others |

What changed:
- Scripts run in a Mirth-compatible mode (`msg` and `tmp` are XML objects built from X12, HL7 v2, XML, JSON or delimited data; `for each`, `.@attribute`, XML literals, `new XML(...)`, `$('name')`, `channelMap`, `globalChannelMap`, `DateUtil`, `router.routeMessage`).
- Rule Builder filters (with AND/OR), Message Builder steps and Mapper steps are converted into scripts. Outbound templates become the starting `tmp`.
- Channel Reader is a real source type, Channel Writer with a fixed target becomes "Another channel", and one without a target becomes "Script only".
- JavaScript Writer scripts run as a destination script.
- Several files are imported together so that a Channel Writer finds its channel in another file.

## What still blocks a channel

1. JavaScript Reader (6 channels): a source that runs a script on a timer. Not built.
2. Scripts that use Java classes, direct database access or Mirth utility classes (14 scripts). They are imported switched off with the original code in comments. The code libraries behind them call Java HTTP and JDBC classes. NexBridge needs its own helpers for HTTP calls and queries before these can run, and each person has to port the library functions that use them.
3. Deploy and undeploy scripts (34 channels). They load environment properties from a file. NexBridge has no configuration map yet; that is the next piece to build, so that hosts and paths are set per environment in the UI.
4. Postprocessor scripts (17 channels) are not run.
5. 151 Channel Writers point at channels that are not among the 64 files.
6. Message storage settings are ignored. NexBridge stores every message.

## Update: after configuration, lifecycle scripts and Java look-alikes
| | First import | Previous | Now |
|---|---|---|---|
| Channels with something that cannot be converted | 64 | 6 | 0 |
| Scripts switched off | 48 | 14 | 4 |
| Configuration values the channels need | - | - | 56 (listed per channel at import) |

The 4 scripts still switched off use java.io.File, java.net.URL, Apache POI (Excel) or net.sf.json. None of the imported scripts has been run against your real systems yet: enter the 56 configuration values, then test each channel with real messages before switching it on.
