# StreamDeck Universal

**English** · [Español](README.es.md)

A free Windows app that gives a second life to LCD key panels from brands such as Mars Gaming, Ajazz and Mirabox.

![Main window with a sample profile](docs/capturas/en/principal.png)

**[Download the latest version](https://github.com/zJose006/streamdeck-universal/releases/latest)** · **[Give feedback](https://github.com/zJose006/streamdeck-universal/issues/new/choose)**

> This is an early version. It has only been tested with a **Mars Gaming MSD-ONE**. If you have another model, your experience helps a lot.

## Why it exists

Budget "Chinese" stream deck-style panels are often good hardware with abandoned software: few options, no updates and no way to add what you are missing. This app was born because the software for my Mars Gaming MSD would not let me do what I wanted.

**It is not meant to replace Elgato's app or any other brand's.** It is a personal project, not affiliated with Elgato, Corsair, Mars Gaming, Ajazz, Mirabox or any other manufacturer or program mentioned here. Their names and logos belong to their owners. If you have an Elgato Stream Deck, its official app is the recommended choice.

## What it offers

- **Only the categories you use:** the **Categories…** window turns each program on or off, with search and filters. Programs start turned off.
- **Built-in actions:** open apps and websites, keyboard shortcuts, type text, mouse, Windows functions, audio files, countdown, stopwatch, clock and PC usage.
- **Multi-action:** several steps with a single key.
- **Spotify and Discord in the background:** the key shows the real state, such as the shuffle mode or whether your microphone is muted.
- **OBS:** record, stream, replay, scenes and studio mode; show or hide sources, change their volume, toggle filters, take screenshots and see dropped frames.
- **Soundpad:** play your sounds without assigning keyboard keys to them.
- **Per-program profiles:** the panel switches by itself when you open VS Code, Photoshop or your browser. In any other program it uses your default profile, and you can also keep one profile fixed.
- **Ready-made profiles** for 30 programs, plus OBS and Soundpad.
- **Use it from your phone:** turn your phone into another panel on the same network.
- **Stream Deck plugins** (`.streamDeckPlugin`) that ship an `.exe` or Node JavaScript. Plugins that are an HTML page do not work.
- **Plugin finder:** search and install the Stream Deck plugins that their authors publish on GitHub. Not all of them work here, and nobody has reviewed them.
- **Icons** that animate when pressed, plus your own images or GIFs.

## What you can use it for

| Use | Example |
|---|---|
| **Streaming and recording** | Switch scenes, record, mute the microphone and play a sound |
| **Work** | Shortcuts for your editor, spreadsheet or design program, always in view |
| **Music** | Control Spotify without leaving what you are doing |
| **Calls** | Mute your Discord microphone and see whether it is open |
| **Games** | Shortcuts and compatible plugins |

## Screenshots

The screenshots use sample data. The app is in English and Spanish: it starts in English, and you can switch to Spanish in **Settings** (the gear at the top).

| Radial menu to add actions | Programs with ready-made keys |
|---|---|
| ![Radial menu with the categories](docs/capturas/en/radial.png) | ![Radial menu with the enabled programs](docs/capturas/en/radial-programas.png) |

| Settings of a key | OBS |
|---|---|
| ![Settings panel of a Soundpad key](docs/capturas/en/ajustes.png) | ![OBS profile with scenes and sources](docs/capturas/en/obs.png) |

| Spotify | On a phone |
|---|---|
| ![Spotify profile](docs/capturas/en/spotify.png) | <img src="docs/capturas/en/movil.png" alt="The Spotify profile on a phone" width="260"> |

| Categories | App settings |
|---|---|
| ![Window to turn categories on and off](docs/capturas/en/categorias.png) | ![Settings window with the version](docs/capturas/en/opciones.png) |

## Requirements

- **64-bit Windows 10 or 11.** There is no Mac or Linux version.
- **About 400 MB** of disk space.
- **A compatible panel or a phone.** Without either you can open and configure the app, but not press physical keys.
- Only if you use them: OBS 30.1 or later, Soundpad from Steam, or desktop Spotify and Discord in Spanish or English.

The ready-made Word, Excel and PowerPoint keys use the shortcuts of Office in the language you choose for the app: English or Spanish.

### Devices

| Status | Models |
|---|---|
| **Tested** | Mars Gaming MSD-ONE (USB `0B00:1000`) |
| **Recognised, untested** | Mars Gaming MSD-TWO and another version of the MSD-ONE; Ajazz AKP153 and AKP03; Mirabox HSV293S and N3; Mad Dog GK150K; Risemode Vision 01; Soomfon; Redragon SS-551; others in the `MODELS` table of [src/device.js](src/device.js); Elgato Stream Deck |

Rotary knobs are not used. On some models, such as the tested MSD-ONE, the panel reports when a key is pressed but not when it is released, so "press and hold" does not work on them.

## Installation

1. Download `StreamDeck-Universal-Setup-….exe` from [the latest version](https://github.com/zJose006/streamdeck-universal/releases/latest).
2. Open it and follow the steps. Windows may show "Windows protected your PC" because the installer is not signed: see [Why does Windows warn me?](#why-does-windows-warn-me). If you trust this page, click **More info > Run anyway**.
3. Connect the panel and open **StreamDeck Universal**.
4. Click an empty key and choose an action.

**If you use MARS GAMING MSD:** while this app is open, it force-closes the Mars Gaming one, because both cannot write to the device at the same time. It does not uninstall it. To go back to it, click **Quit** in this app. If you use another brand's software, close it yourself first.

The X hides the window and the app keeps running next to the clock. To close it, use **Quit**.

**Updating:** from 0.3.0 on, the app updates itself from **Settings > Check for updates**. If you have an older version, download the installer once more.

### Why does Windows warn me?

**The blue "Windows protected your PC" window** is SmartScreen. It does not mean that a virus was found. It appears because:

- **The installer has no digital signature.** Windows shows "Unknown publisher". Signing certificates usually cost money every year, and this is a free project.
- **Few people have downloaded it.** SmartScreen relies on reputation, and each new version starts again from zero.

**If your antivirus names a specific threat**, that is a different warning. It may be a false positive, because the app does things that malware also does:

- It sends keystrokes and mouse clicks: that is how shortcuts work.
- It closes other programs: the Mars Gaming software, and the ones you choose in **Close app**.
- It runs a PowerShell script, [`apps.ps1`](src/apps.ps1), to read and control Spotify and Discord.
- It can start with Windows, only if you turn that on.

Do not turn off your antivirus or add an exception just because this page says so. First:

1. Make sure you downloaded it from [this repository's releases](https://github.com/zJose006/streamdeck-universal/releases).
2. Compare the file's fingerprint with the SHA-256 at the end of the release notes. In PowerShell, from the download folder:

   ```powershell
   Get-FileHash .\StreamDeck-Universal-Setup-*.exe
   ```

3. If you want a second opinion, upload the file to [VirusTotal](https://www.virustotal.com).
4. [Open an issue](https://github.com/zJose006/streamdeck-universal/issues/new/choose) with the name of the threat and your antivirus.

If the fingerprint does not match, delete the file. If you still have doubts, do not install it: you can review the code and start the app from it, as explained below.

Microsoft Defender found no threats in the 0.3.2 installer when it was scanned on 22 December 2026. That is one antivirus on one day, not a guarantee.

### From source

You need [Node.js](https://nodejs.org) 22 or later.

```
git clone https://github.com/zJose006/streamdeck-universal.git
cd streamdeck-universal
npm install
npm start
```

`npm test` runs the tests and `npm run dist` builds the installer in `dist/`.

## Connecting OBS and your phone

**OBS**
1. In OBS, open **Tools > WebSocket Server Settings**, enable the server and keep port 4455.
2. In the app, add a key from the **OBS** category and type the password in its settings.

The **Go live** key, and stopping a recording, ask for a second press within 2 seconds. You can turn that off in the settings of each key; inside a multi-action it is never asked.

**Phone**
1. Click the phone icon at the top and turn the connection on.
2. Scan the QR code with a phone on the same network. Use Safari on iPhone and Chrome on Android.

## Privacy and security

- The app has no accounts, no telemetry and no server of its own. Plugins you install may connect to the internet by themselves.
- The plugin finder contacts GitHub only when you open it or install a plugin from it.
- The installed app asks GitHub once a day whether there is a new version. It only downloads it if you click **Update**.
- Profiles and settings are stored in `%APPDATA%\StreamDeck Universal`.
- The OBS password is stored encrypted by Windows. Text in **Type text** is not: do not use it for passwords.
- The phone connection is off by default. It is protected by the key in the link, but **not encrypted**: use it only on networks you trust and do not share the link.
- A plugin is a program that runs on your PC. Only install those you know.

## Feedback

[Open an issue](https://github.com/zJose006/streamdeck-universal/issues/new/choose) to report a problem, suggest an idea or say whether your panel works. You can write in English or Spanish. The most useful thing right now is knowing **which models work**. Do not include passwords or the phone link in your screenshots.

## Credits

- The USB protocol was written from what is documented in [mirajazz](https://github.com/4ndv/mirajazz) and [opendeck-akp153](https://github.com/4ndv/opendeck-akp153).
- Elgato Stream Decks use [@elgato-stream-deck/node](https://github.com/Julusian/node-elgato-stream-deck) (MIT).
- Icons are from [Lucide](https://lucide.dev) (ISC, in `src/ui/ICONS-LICENSE.txt`).
- Program logos are from [gilbarbara/logos](https://github.com/gilbarbara/logos), [Simple Icons](https://simpleicons.org), [Devicon](https://devicon.dev), [Skill Icons](https://github.com/tandpfun/skill-icons) and [vscode-icons](https://github.com/vscode-icons/vscode-icons) (CC0 and MIT, in `src/ui/logos/LICENSE.txt`). They are trademarks of their owners.
- Made with [Electron](https://www.electronjs.org) and with help from Claude Code.

## License

[MIT](LICENSE): you may use, modify and share the code as long as you keep the copyright notice. Third-party libraries, icons and plugins have their own licenses. StarDeck and other plugins are not included.
