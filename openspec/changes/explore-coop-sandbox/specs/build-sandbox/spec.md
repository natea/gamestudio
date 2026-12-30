# Spec Delta

## Purpose

Keep the user's computer safe from the code a coding agent writes and runs while building a game, by running that work inside an isolated virtual machine per game and letting only checked changes back out.

## ADDED Requirements

### Requirement: Choose whether to build in a sandbox
The studio SHALL offer a Build sandbox setting with two choices: Off, which builds on the host as before, and a VM sandbox. Off SHALL be the default for new and existing installs. The setting SHALL show whether the sandbox is ready to use and, if it is not, what to install or set up.

#### Scenario: Existing install keeps building on the host
- **WHEN** a user who has never changed the setting starts a run
- **THEN** the run happens on the host exactly as before, and nothing new needs to be installed

#### Scenario: Sandbox tools missing
- **WHEN** the user picks the VM sandbox and the sandbox tool or its VM backend is not installed or not set up
- **THEN** Settings says which one is missing and how to install or set it up, and runs do not start until it is fixed or the setting is turned off

### Requirement: Agent, install, build and playtest run inside the sandbox
With the sandbox on, every program the studio starts for a game's build loop SHALL run inside that game's VM: the coding agent, package installation, the build and the playtest. The studio, its preview server and asset generation SHALL stay on the host.

#### Scenario: A package install script tries to touch the host
- **WHEN** a dependency's install script, run during a sandboxed build, writes outside the game folder or reads the user's home folder
- **THEN** it only reaches the VM's own filesystem, and no file on the host changes

#### Scenario: Assets are still made on the host
- **WHEN** a sandboxed game asks for a new asset
- **THEN** the studio generates it on the configured render host from the host, and the render host's address and credentials are never given to the VM

### Requirement: One sandbox per game
Each game SHALL have its own VM. One game's VM SHALL NOT be able to read or change another game's files or VM.

#### Scenario: Two games build at once
- **WHEN** two games run their build loops at the same time with the sandbox on
- **THEN** each runs in its own VM, and neither can see the other's files

### Requirement: Files come back only through the studio's checks
The game's files SHALL go into the VM as a copy, never as a live mount of the host folder. After each run the studio SHALL bring the VM's copy back to a staging area on the host, treat it as untrusted, run the same changed-file and protected-file checks it runs today, and copy only an accepted result into the project. A rejected run SHALL leave the host project unchanged.

#### Scenario: The agent changes a protected file inside the VM
- **WHEN** a sandboxed run changes a file the studio protects, such as its own records or the playtest hook
- **THEN** the run fails as it would on the host, and the host project, its history and its protected files are unchanged

#### Scenario: The VM's copy contains a link pointing outside the game
- **WHEN** the copy brought back from the VM contains a symbolic link or path that would resolve outside the game folder
- **THEN** the studio rejects it and nothing outside the game folder is written

### Requirement: Host secrets stay out of the sandbox
The only credential that SHALL enter a game's VM is the chosen coding agent's own sign-in. Where the sandbox offers a credential proxy for that agent, the studio SHALL use it so the raw key stays on the host. Render-host, publishing, git hosting and any other host credentials SHALL NOT enter the VM.

#### Scenario: Publishing credentials exist on the host
- **WHEN** the user has signed in to a publishing service and starts a sandboxed run
- **THEN** no publishing credential is present in the VM's environment or files

#### Scenario: Agent supported by the credential proxy
- **WHEN** the chosen agent is one the sandbox's credential proxy supports and the proxy is set up
- **THEN** the VM holds only the proxy's per-VM token, not the agent's raw API key

### Requirement: Fail closed when the sandbox is unavailable
With the sandbox on, if a game's VM cannot be created, started or reached, the run SHALL fail with a message saying why and how to fix it. The studio SHALL NOT fall back to running that work on the host.

#### Scenario: The VM will not start
- **WHEN** the sandbox is on and the game's VM fails to start
- **THEN** the run stops with an explanation, nothing runs on the host in its place, and the game's files are unchanged

### Requirement: Sandbox lifecycle follows the game
The studio SHALL create a game's VM the first time that game runs with the sandbox on, reuse it for later runs, offer a way to reset it, and destroy it when the game is deleted.

#### Scenario: Reset a sandbox
- **WHEN** the user resets a game's sandbox
- **THEN** its VM is destroyed and a fresh one is made from the game's current files on the next run, and the game's files and history are unchanged

#### Scenario: Delete a game
- **WHEN** the user deletes a game that has a VM
- **THEN** the VM and its disk are destroyed too
