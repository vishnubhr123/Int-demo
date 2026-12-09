# Soak and chaos report (3b9918)

Started 2026-12-08T21:25:21.337Z, 10 minutes at 20 messages per second, servers: 2.

**Result: PASSED**

| Target | Result | Measured |
|---|---|---|
| No accepted message lost | pass | 0 lost of 11940 accepted |
| No duplicate delivery | pass | 0 duplicates |
| Every send accepted or refused for a reason | pass | 0 sends failed after retries |
| p95 end-to-end under 10 s outside chaos windows | pass | p95 481 ms over 7610 messages (all messages: p95 10810 ms) |

## Numbers

| Sent | Accepted | Refused | Delivered (counter) | Duplicates | Lost | Error messages | p50 | p95 | p99 | max |
|---|---|---|---|---|---|---|---|---|---|---|
| 11940 | 11940 | 0 | 11940 | 0 | 0 | 0 | 264 ms | 10810 ms | 30964 ms | 31675 ms |

The counter refused 1960 deliveries during its outage; NexBridge retried them.

## Timeline

| Time (UTC) | Event | Detail |
|---|---|---|
| 21:25:20 | servers | 2 servers up, data in C:\Users\hp\AppData\Local\Temp\nb-soak-3b9918 |
| 21:25:21 | channel | 019047a4-101b-449d-9e75-61c97ea73d6f deployed |
| 21:25:21 | load | 20/s for 10 min |
| 21:27:51 | chaos | counter outage 30 s |
| 21:27:51 | chaos done | counter outage 30 s: ok |
| 21:29:52 | chaos | crash a server (kill, no drain), start it 20 s later |
| 21:30:16 | chaos done | crash a server (kill, no drain), start it 20 s later: restarted |
| 21:31:51 | chaos | database paused 15 s |
| 21:32:06 | chaos done | database paused 15 s: resumed |
| 21:35:22 | load done | 11940 sent, 11940 accepted |
| 21:35:22 | drained | 11940 unique at the counter |

Delivered and duplicates are counted by the independent counter (tools/soak/counter.mjs), not by NexBridge.
