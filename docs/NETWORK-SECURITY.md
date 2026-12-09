# Network security policy

Open Worker Mobile talks to one place only: the OpenWorker server you add. This page explains
how it protects your access token and your data on the way there, and why it still allows
plain `http://` connections.

## Why plain http is allowed

OpenWorker is self-hosted. Many servers run on a home or office network, or on a private
network such as Tailscale, without a TLS certificate. Refusing every `http://` address would
make the app unusable for those servers, so the app allows them. In return, it treats every
connection according to how exposed it is, and it never hides that from you.

The app sorts every server address into one of three groups:

| Group                   | Examples                                                                                                                                                 | What the app does                                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Encrypted**           | `https://ow.example.com`, `https://box.tailnet.ts.net`                                                                                                   | Connects normally.                                                                                                          |
| **Private network**     | `http://192.168.1.20:8765`, `http://10.0.0.5`, `http://box.local`, Tailscale addresses (`100.64.0.0/10`, `fd7a:115c:a1e0::/48`, `*.ts.net`), `localhost` | Connects, and marks the server "not encrypted, private network" in the server list. Asks before sending a provider API key. |
| **Public, unencrypted** | `http://203.0.113.7:8765`, `http://ow.example.com`                                                                                                       | Shows a "Not encrypted" warning, asks for explicit consent before the token is sent, and never sends provider API keys.     |

Names without a dot (such as `http://nas`) count as public, because a DNS search domain could
resolve them to a public address.

## How the token is protected

- **Stored in secure storage:** the Keychain on iOS and the Keystore on Android, never in
  plain files or logs.
- **Sent only to its own server:** in the `X-OpenWorker-Token` header, and in the
  WebSocket subprotocol for live sessions. Opening a link never sends it anywhere else.
- **Sent unencrypted only with your consent:** over public plain http, the app asks first
  ("Send the token unencrypted?") and remembers the answer for that server only.
- **Fresh on rotation:** if the server answers 401, the app stops using the saved token and
  asks you to sign in again.

## What we recommend

Use an encrypted connection whenever the server is reachable from outside your own network:

1. **Tailscale with HTTPS (recommended).** No ports opened to the internet, and a real
   certificate. See [docs/TAILSCALE.md](TAILSCALE.md).
2. **A reverse proxy with TLS** (Caddy, nginx, Traefik) in front of the server, with a
   certificate from Let's Encrypt.
3. **Plain http on a private network** (home Wi-Fi, office LAN, a Tailscale address) is
   acceptable when you trust everyone on that network.

Avoid plain http over the public internet: anyone on the way can read the token and use
your server.

## Platform settings, and why they are needed

- **iOS App Transport Security:** the app sets `NSAllowsArbitraryLoads`, because the
  addresses of self-hosted servers are not known in advance and many have no certificate.
  The rules above take the place of ATS for the token. `NSLocalNetworkUsageDescription`
  explains the local network prompt iOS shows before the app reaches a LAN server.
- **Android:** `usesCleartextTraffic` is enabled for the same reason.

The following explanation is used for App Store and Google Play review:

> Open Worker Mobile is a client for self-hosted OpenWorker servers that the user runs on
> their own hardware, usually on a home or office network or a private VPN such as
> Tailscale, often without a TLS certificate. The server address is entered by the user and
> is not known in advance. The app warns before sending credentials over unencrypted public
> connections and never sends provider API keys over them.

## Reporting a problem

If you find a way the token or your data could leak, please report it privately as described
in [SECURITY.md](../SECURITY.md).
