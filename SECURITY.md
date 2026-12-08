# Security

## Reporting a problem

Please report security problems privately, through GitHub's **Report a vulnerability** button on
this repository's Security tab. Don't open a public issue. Include what you found, how to
reproduce it, and what an attacker could do with it.

You should get a reply within a week. Fixes are released as soon as they are ready, and the
report is credited unless you prefer otherwise.

If the problem is in the OpenWorker server rather than this app, report it to the
[OpenWorker project](https://github.com/andrewyng/openworker/security) instead.

## How the app handles your server

- The access token is stored in the platform's secure storage (Keychain on iOS, Keystore on
  Android) and sent only to the server it was saved for.
- The app warns before using plain `http://` outside a private network.
- Messages and tool output from the server and the model are shown as text, never run as code.
- Web pages a coworker made open in a sandboxed view that can't load anything from the network or
  navigate away (a strict Content Security Policy). PDFs open with scripts off.
- The app has no analytics and no third-party services; it talks only to your server.
