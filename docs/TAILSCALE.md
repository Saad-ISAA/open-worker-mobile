# Connecting over Tailscale

[Tailscale](https://tailscale.com) puts your phone and your OpenWorker server on the same
private network (a _tailnet_), wherever they are. It is the easiest way to use the app away
from home without opening anything to the internet. The OpenWorker desktop app recommends it
for remote machines too.

You need a Tailscale account, the Tailscale app on your phone, and Tailscale on the computer
that runs the OpenWorker server, all signed in to the same tailnet.

## Option A: HTTPS with `tailscale serve` (recommended)

This gives the server a real HTTPS address with a valid certificate, so nothing travels
unencrypted, not even inside the tailnet.

1. In the Tailscale admin console, turn on **MagicDNS** and **HTTPS certificates**
   (DNS settings).
2. On the server, with OpenWorker running on port 8765:

   ```sh
   tailscale serve --bg 8765
   ```

   Tailscale prints the address, for example `https://my-server.tail1234.ts.net`.

3. In the app, tap **Add server**, enter that address and the server's access token, and tap
   **Test and save**.

`tailscale serve` only accepts connections from your tailnet. To stop it, run
`tailscale serve --https=443 off`.

## Option B: the server's Tailscale IP

If you can't turn on HTTPS certificates, use the server's tailnet address directly:

1. Make sure the OpenWorker server listens on more than `127.0.0.1`. For example, start it
   with `--host 0.0.0.0`, or publish the port with Docker as `-p 8765:8765`.
2. Find the server's address with `tailscale ip -4` (a `100.x.y.z` address) or use its
   MagicDNS name (`my-server.tail1234.ts.net`).
3. In the app, add `http://100.x.y.z:8765` (or `http://my-server.tail1234.ts.net:8765`).

Tailscale encrypts the connection between devices (WireGuard), so the app treats these
addresses as a private network: it connects without the public-network warning, but still
asks before sending a provider API key over plain http. See
[NETWORK-SECURITY.md](NETWORK-SECURITY.md).

## Troubleshooting

- **The server can't be reached.** Check that both devices show as connected in the
  Tailscale app, and that the server's firewall allows the port from the tailnet.
- **A Tailscale address only works on Wi-Fi.** Make sure the Tailscale VPN is switched on in
  the phone's Tailscale app; iOS and Android only route tailnet addresses while it is on.
- **"Not encrypted" on a `ts.net` address.** You used `http://`. Use the `https://` address
  from `tailscale serve` (Option A) instead.
