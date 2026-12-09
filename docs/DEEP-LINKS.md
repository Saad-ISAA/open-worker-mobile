# Links into the app

The app opens `openworker://` links. They are handled by the app's routes, so they also work
when the app is not running yet.

| Link                                      | Opens                                                                                                                                                                      |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `openworker://connect/edit?url=<address>` | **Add server**, with the address filled in and a note that it came from a link. You still enter the token and tap **Test and save**: a link never adds a server by itself. |
| `openworker://session/<session id>`       | That session on the active server. Add `?title=<title>` to show its title before it loads.                                                                                 |
| `openworker://sessions`                   | The sessions list.                                                                                                                                                         |
| `openworker://inbox`                      | The Inbox.                                                                                                                                                                 |
| `openworker://automations`                | Automations.                                                                                                                                                               |

Links never carry an access token. A `token` parameter is ignored, so a link can't connect
the app to a server you didn't choose.

Example, for a "Connect your phone" page on your server's network:

```
openworker://connect/edit?url=https%3A%2F%2Fmy-server.tail1234.ts.net
```
