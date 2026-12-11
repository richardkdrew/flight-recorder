# Retro: 3 changes accepted 2026-11-03 to 2026-11-17

## reading-stats (paper-lantern)

Delivery `d5eab718b6ea8515fbe38d5ed3b4aa92`, accepted 2026-11-03 (`7176e8b04f2fbf046a94c29f897ecad3`).

build attempts: 1, spec review rounds: 1, code review rounds: 1, rule stops: 0, timeouts: 0

| Stop | Event | Your answer | Event | Waited |
|---|---|---|---|---|
| design ended: succeeded | `a78cd6a7b684d916fb3b20ef122cf86f` | approved | `0c4c7cbe551824c4bda5e13fa230ad4f` | 15 min |
| build ended: succeeded | `041b7008eee72649552df3446c2311ce` | accepted | `7176e8b04f2fbf046a94c29f897ecad3` | 2 h 45 min |

Friction notes: none.

## tide-alerts (tide-tables)

Delivery `32f85de98f85494e3c26466b645648de`, accepted 2026-11-11 (`b6de99627d585c189a81e1e4fb99fef8`).

build attempts: 2, spec review rounds: 0, code review rounds: 2, rule stops: 1, timeouts: 0

| Stop | Event | Your answer | Event | Waited |
|---|---|---|---|---|
| escalated: rules (1) | `da640d83103eb43bedc8dd972aa6cdca` | allowed | `3db783e8a6f63e9271adb1a7a539c903` | 18 h 39 min |
| build ended: succeeded | `d30d2cf2a07ddcf9f0905577e42e5810` | accepted | `b6de99627d585c189a81e1e4fb99fef8` | 2 h 13 min |

Friction notes:

- the dependency escalation waited overnight because I did not see it until the morning (`2b00fbfddd465d1e8b9d3f19445dc37e`)

## dark-mode (paper-lantern)

Delivery `9b85a104288f226a7f47f6d39ce8f858`, accepted 2026-11-17 (`ca8f0134badedce13d5029c246066cdd`).

build attempts: 1, spec review rounds: 0, code review rounds: 1, rule stops: 0, timeouts: 0

| Stop | Event | Your answer | Event | Waited |
|---|---|---|---|---|
| build ended: succeeded | `ffa01b2a48765be19e93c2480cb33428` | accepted | `ca8f0134badedce13d5029c246066cdd` | 1 h 18 min |

Friction notes: none.

## Other friction notes

- the spec review's comments arrived after I had already approved the spec (`6e92651aa7daee50ce0f553c5c3b4976`)

## Causes that repeat

1. Changes waited hours on the owner, some of them overnight. (3 changes, 5 events): `da640d83103eb43bedc8dd972aa6cdca`, `3db783e8a6f63e9271adb1a7a539c903`, `2b00fbfddd465d1e8b9d3f19445dc37e`, `7176e8b04f2fbf046a94c29f897ecad3`, `ca8f0134badedce13d5029c246066cdd`

## What went well

- dark-mode passed its code review the first time. `ca713d7399eb4a81576fb0013e7ca891`, `ca8f0134badedce13d5029c246066cdd`
