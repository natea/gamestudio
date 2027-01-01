# Set up the coding agents

Game Studio builds games with a coding agent that is installed and signed in **on the computer that runs the studio**. If the studio runs on a server, such as a DGX Spark, the agents on your laptop don't count: set them up on the server.

You need one. You can set up several and switch between them in **Settings**, **Coding agent**.

| Agent | What it needs | On a server over ssh |
| --- | --- | --- |
| [Claude Code](#claude-code) | A paid Claude plan or an Anthropic API key. The studio is tested with it most | Works |
| [Codex](#codex) | A ChatGPT plan or an OpenAI API key | Works |
| [OpenCode](#opencode) | An account or key at a model provider, or your own model server | Works, with one extra step |
| [Gemini CLI](#gemini-cli) | A paid Gemini API key or a company Code Assist license | With an API key. Not yet run end to end with the studio |
| [Grok Build](#grok-build) | A Grok Build account | Not tried. It comes with a desktop app |

Each section gives the commands for a Mac or Linux. On Windows, follow the agent's own site.

## Before you start on a server

The examples use `spark` as the server's ssh name. Two things are different there.

**The studio's service looks for programs in a few folders only**, whatever your own terminal finds:

```
~/.local/bin   ~/.bun/bin   /usr/local/bin   /usr/bin   /bin
```

An agent anywhere else shows "Not installed". Link it into `~/.local/bin`, as the OpenCode section does.

**A command given straight to ssh may not find `~/.local/bin`.** Write the whole path, in quotes, so that `~` means the server's home folder. Use `-t` when signing in, so that you can type:

```sh
ssh -t spark '~/.local/bin/claude auth login'
```

Sign in as the same user the studio runs as. Anyone who has the studio's link uses these accounts through the studio, so keep the link to yourself.

## Claude Code

```sh
curl -fsSL https://claude.ai/install.sh | bash     # installs to ~/.local/bin
claude auth login
claude auth status
```

On a server:

```sh
ssh spark 'curl -fsSL https://claude.ai/install.sh | bash'
ssh -t spark '~/.local/bin/claude auth login'
ssh spark '~/.local/bin/claude auth status'
```

Open the link it shows on your own computer. If the page gives you a code, paste it into the terminal. The status should say `"loggedIn": true`.

Update with `claude update`. [Claude Code's setup guide](https://code.claude.com/docs/en/setup)

## Codex

```sh
curl -fsSL https://chatgpt.com/codex/install.sh | sh     # installs to ~/.local/bin
codex login
codex login status
```

On a server, sign in with a code:

```sh
ssh spark 'curl -fsSL https://chatgpt.com/codex/install.sh | sh'
ssh -t spark '~/.local/bin/codex login --device-auth'
ssh spark '~/.local/bin/codex login status'
```

Signing in with a code must first be allowed in ChatGPT's security settings. In a company workspace, an administrator allows it.

Update by running the installer again. If you installed Codex with npm, update it with npm, so that you don't end up with two copies. [Codex's sign-in guide](https://developers.openai.com/codex/auth)

### Codex installed with nvm

Codex is then in a folder the service doesn't search. Link it, with your own Node version in the path:

```sh
ssh spark 'ln -s ~/.nvm/versions/node/v22.22.2/bin/codex ~/.local/bin/codex'
```

Make the link again when you change Node versions.

## OpenCode

```sh
curl -fsSL https://opencode.ai/v2/install | bash     # installs to ~/.opencode/bin
opencode auth login                                  # choose a provider
opencode auth list
```

On a server, link it to where the service looks:

```sh
ssh spark 'curl -fsSL https://opencode.ai/v2/install | bash'
ssh spark 'mkdir -p ~/.local/bin && ln -s ~/.opencode/bin/opencode ~/.local/bin/opencode'
ssh -t spark '~/.local/bin/opencode auth login'
ssh spark '~/.local/bin/opencode auth list'
```

The provider you chose should be in the list, marked `stored`.

To use a model on your own server instead, no sign-in is needed. See [Choose its model](install.md#choose-its-model). If Settings says **Model not ready**, OpenCode is set to your own model server and that server doesn't answer: start it, or turn off **Use my own model server**.

Update with `opencode upgrade`. [OpenCode's guide](https://opencode.ai/docs/)

## Gemini CLI

Since June 18, 2026, free accounts and Google AI Pro and Ultra plans [no longer work with Gemini CLI](https://github.com/google-gemini/gemini-cli). Google moved them to Antigravity CLI, which Game Studio doesn't support yet. You need a paid API key or a company Code Assist license.

It needs Node.js 20 or newer. Install it with [bun](https://bun.sh):

```sh
bun add -g @google/gemini-cli     # installs to ~/.bun/bin
```

Or with npm: `npm install -g @google/gemini-cli`. On a server, check that it ends up in one of the folders above.

Make a key in [Google AI Studio](https://aistudio.google.com/apikey), in a project with billing turned on. Every build is charged to that project, so set a budget alert. Then put the key in a file that only you can read:

```sh
umask 077
mkdir -p ~/.gemini
nano ~/.gemini/.env
```

The file has one line:

```
GEMINI_API_KEY=your-key
```

On a server:

```sh
ssh spark '~/.bun/bin/bun add -g @google/gemini-cli'
ssh -t spark 'umask 077; mkdir -p ~/.gemini && nano ~/.gemini/.env'
```

There is no command that shows whether the key works. The studio sees that there is one, and a wrong key shows up at the first request.

Update by running the install command again with `@google/gemini-cli@latest`. [Gemini CLI's sign-in guide](https://geminicli.com/docs/get-started/authentication)

## Grok Build

The studio runs `grok-build agent`, which comes with the Grok Build desktop app. Install the app from [its site](https://docs.grok.com/build), and check that `grok-build` works in a terminal. Then:

```sh
grok-build agent login
grok-build agent status
```

Its default model must be one your plan includes.

The separate `grok` command is another program, and the studio doesn't use it. Grok Build has not been tried on a server without a screen. Use one of the other agents there.

## Check that the studio sees them

Open **Settings**, **Coding agent** and choose **Check again**. Each agent says **Ready** with its version, or what is missing.

To see what the service on a server can find:

```sh
ssh spark 'PATH=$HOME/.local/bin:$HOME/.bun/bin:/usr/local/bin:/usr/bin:/bin; for one in claude codex opencode gemini; do command -v $one || echo "$one: not found"; done'
```

| Settings says | What to do |
| --- | --- |
| Not installed, but it is | It is in a folder the service doesn't search. Link it into `~/.local/bin` |
| Not signed in | Sign in again, on the computer that runs the studio. A saved sign-in can end |
| Model not ready | OpenCode's own model server doesn't answer. Start it, or turn off **Use my own model server** |
| This version is older | Update the agent if a request fails |

None of this needs a restart of the studio.

## Keys and passwords

- The studio never asks for or saves an agent's sign-in. Each agent keeps its own, in its own folder.
- If you have a plan, sign in with it and don't also set an API key. An agent that finds a key may use it, and charge for it, instead of your plan.
- Never put a key in a game's folder, in the studio's settings file, or in a chat with an agent.
- To sign out: `claude auth logout`, `codex logout`, `opencode auth logout`, `grok-build agent logout`. For Gemini CLI, delete the line in `~/.gemini/.env`.
