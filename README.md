# Flight Recorder

Flight Recorder is an agent that reads the event log a software factory keeps, explains how each of its deliveries went, and suggests one improvement to the factory at a time.
The factory is orc: its owner agrees a spec, and agents build it, test it and review it before the owner accepts the result.
Flight Recorder was built by orc too, so its own changes are in the log it reads.
The [public site](https://flight-recorder-site.richardkdrew.workers.dev) shows this project's own deliveries, stories and prepared answers.

The factory built the thing that critiques the factory.

## What it does

- `flight ask` answers a question about the factory's deliveries, such as which one took longest.
- `flight retro` writes a retro of the last 5 accepted changes, or of those since a day: the causes that repeat, and what went well.
- `flight propose` writes the same retro, then drafts one change to the factory from its causes.

Every claim it makes cites the event ids it rests on, and the code checks each one before anything is printed.
It only ever reads the log. The one thing it writes is an issue, and only once you have read the proposal and confirmed it.

## Who can do what

- `flight ask` and `flight retro` work for anyone, on the synthetic data set below.
- `flight propose` drafts a proposal for anyone, but opens an issue only for the factory's owner, or someone the owner has given access.
  It opens the issue with your own `gh` login, so the factory repository's permissions decide; Flight Recorder checks no identity itself.

## Install

You need Node 26, as `.node-version` says; fnm reads that file, if you use it.

```sh
make setup
make install
```

`make setup` installs the locked packages, and `make install` puts `flight` on your PATH.
Instead of `make install`, `make build` makes `dist/flight`, which carries its own copy of Node and runs on its own, from any folder.

`flight ask`, `flight retro` and `flight propose` call Claude through the Anthropic API, and need one of these:

- the Anthropic CLI's sign-in: install [`ant`](https://platform.claude.com/docs/en/api/sdks/cli) and run `ant auth login` once; Flight Recorder finds it on its own;
- an API key in `ANTHROPIC_API_KEY`. A key that is set is used even when you have signed in.

Each question spends a little on your Anthropic account; a proposal is two calls, the retro's and its own.

## Try it without a factory

The repository holds a synthetic data set, `data/synthetic/events.jsonl`: events shaped just like a real factory's log, from projects that were made up.
Write it into a log of your own, then point each command at that log with `--log`:

```sh
flight seed /tmp/flight-demo.db
flight ask "Which delivery took longest?" --log /tmp/flight-demo.db
flight retro --log /tmp/flight-demo.db
flight propose --log /tmp/flight-demo.db
```

`flight seed` writes only a new file, so delete `/tmp/flight-demo.db` before seeding it again.

## Proposing an improvement

```sh
flight propose [--since <YYYY-MM-DD>] [--log <file>]
```

It takes `--log` and `--since` just as `flight retro` does: `--log` reads a log other than the factory's own, and `--since` covers the changes accepted since that day, rather than the last 5.

It prints the retro first, then one proposal: a title, the problem, and the change, with the events it rests on.
When the retro finds no cause that repeats, there is nothing to draft from, and it says `not enough data yet` instead.

At a terminal, it then asks `[y/N]` before opening the proposal, exactly as it was printed, as an issue on the factory's repository through `gh`.
Any answer but `y` or `yes` opens nothing, and with no terminal it does not ask and opens nothing.

A proposal that holds a change's or a project's name, a path or an email address is withheld: it is not printed, and the reason goes to stderr.
Run it again for a new draft.

## On a factory's own log

With no `--log`, `flight ask`, `flight retro`, `flight propose` and `flight export` read the factory's own log, `$XDG_STATE_HOME/factory/events.db`, which is `~/.local/state/factory/events.db` unless you set `XDG_STATE_HOME`.
Give `--log` the path of another log, such as one kept by orc, the factory before it.
Each opens its log read-only.

`flight export <file>` writes this project's own events to a file for the public site, with paths, email addresses and other projects' names replaced.
The factory's log names each pull request itself, so only an export of orc's log needs `gh`.

On the factory's log, a retro covers outcomes rather than accepted changes: the last 5 you made Complete, or, with `--since`, those made Complete since that day.
An outcome you reopened is left out until you make it Complete again.
A proposal from this log opens on `richardkdrew/agentic-software-factory-v3`, and one from a log of orc's on `richardkdrew/agentic-orc-factory`.

## How it was built

Each change to Flight Recorder went through the factory.
Its pull request holds the spec, the acceptance tests, the review findings and the owner's decisions: see the [merged pull requests](https://github.com/richardkdrew/flight-recorder/pulls?q=is%3Apr+is%3Amerged).
The [public site](https://flight-recorder-site.richardkdrew.workers.dev) shows the same deliveries, with stories and prepared answers.
The specs are in [`docs/specs/`](docs/specs/), the design is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), and the decisions behind it are in [`docs/adr/`](docs/adr/).

## Development

- `make check` runs the format, lint and type checks, the unit tests and an audit of the runtime packages; it never calls a live model.
- `acceptance/run` runs the acceptance tests.

Both also run on every pull request, on GitHub Actions.

## Licence

MIT: see [`LICENSE`](LICENSE).
