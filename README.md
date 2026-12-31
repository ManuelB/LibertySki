# Liberty Ski

A 3D ski game you control with your whole body. A webcam watches you lean, squat, jump and push with your arms, and your character does the same on the real trails of Liberty Mountain Resort in Pennsylvania.

**[Play it in your browser](https://manuelb.github.io/LibertySki/)**, no installation needed. It also works with keyboard or touch if you have no camera.

![Skiing through the gates along the blue line](docs/screenshots/run.jpg)

| | |
|---|---|
| ![Dressing room with two characters choosing skis](docs/screenshots/dressing-room.jpg) **Dressing room:** choose helmet, jacket and skis | ![Trail choice with a view of the mountain](docs/screenshots/trail-choice.jpg) **Eight real trails** from OpenSkiMap |
| ![Split screen with two skiers](docs/screenshots/two-players.jpg) **Two players** on one screen | ![Five people skiing the same trail online](docs/screenshots/online.jpg) **Up to five people online** with video and voice (the green pictures are a test image in place of the webcams) |

![Result screen with points for gates, line and speed](docs/screenshots/result.jpg)

## Two ways to play

| | In the browser | With `start.py` on your own computer |
|---|---|---|
| One or two players on one screen | yes | yes |
| Body control with the webcam | yes | yes |
| Up to five people online with video and voice | yes | yes |
| Leaderboard | public, one for each trail | on your home network, one for each trail |
| [Statistics](#privacy) | a grown-up has to agree before the game opens | none |
| TV shows the game, laptop camera controls it | no | yes |

The browser version is a static page on GitHub Pages. The TV and a leaderboard of your own need a small server, and that is what `start.py` provides. It only needs Python 3, no other packages.

```sh
git clone https://github.com/ManuelB/LibertySki.git
cd LibertySki
python3 start.py
```

Then open `http://localhost:8080`.

The camera image never leaves your device unless you join an online room.

## Moves

| Move | In the menu | On the trail |
|---|---|---|
| lean sideways | browse | steer |
| raise both arms | confirm | |
| deep squat | in the dressing room, hold briefly: one step back | push for more speed, duck under the arch |
| jump | | over the ramp |
| both hands quickly down from chest height | | pole push, makes you faster at any speed |

Keys: player 1 uses the arrow keys and Enter, player 2 uses A, D, S, W and E. In the dressing room, arrow down or S goes one step back.

Warm up first, clear some space around you, and stop at once if you feel pain or dizziness.

## Points (1000 at most)

Gates and obstacles 420, blue line 180, speed 400. Speed only counts in proportion to how well you follow the course.

## Playing online together

Up to five devices ski the same trail at the same time, one person per device. Everyone can see and talk to each other.

1. Open the [game in your browser](https://manuelb.github.io/LibertySki/) and choose "Network mode"
2. Enter a nickname, choose "Enter room", and allow camera and microphone
3. Whoever was in the room first picks level and trail and starts the race

The room is called **SkiFun** unless you type another name. On the website, everyone who plays the game can enter SkiFun, so camera and microphone stay off there until you choose "Show cam" and "Unmute". To be among yourselves, agree on a room name that strangers cannot guess, or choose "New private room" and send the link to the others.

A room opens when the first person enters and exists as long as someone is in it. If the host leaves, the person who has been there longest takes over. If the connection drops, the game rejoins on its own.

Video, voice and game state travel encrypted and directly between the devices (WebRTC). To find each other, the browsers use [Trystero](https://github.com/dmotz/trystero) and public Nostr relays. The relays see your IP address, but neither the room name nor video, voice or game data. They could find out a simple room name by guessing. The browser also asks a public STUN server from Google for its own address. Everyone in a room connects directly and can therefore see the IP addresses of the others, so only share the room with people you know. In SkiFun, that can be strangers.

If you end up alone in a room, check its name and the clock of your device. A clock that is more than a minute off gets in the way. Strict company, school or mobile networks can block direct connections. The players affected then cannot join, or have no video and voice with each other. [Why Trystero?](docs/network-options.md)

### With your own server

`start.py` offers network mode without any public relays. Run `python3 start.py`, open `http://localhost:8080` and continue as above.

**On the same Wi-Fi:** the others open `https://<address of the laptop>:8443`. The `s` matters, otherwise the browser blocks camera and microphone. The certificate is self-signed, so the browser warns you the first time. Accepting it once is enough. If a firewall blocks the port on Ubuntu, run `sudo ufw allow 8443/tcp`.

**Over the internet:** the laptop needs a public HTTPS address. The easiest way is `cloudflared` by Cloudflare, which works without an account: `cloudflared tunnel --url http://localhost:8080`. Everyone then opens the `https://` address it prints, including the laptop itself. While the tunnel is running, anyone who knows the address can reach the game. A room can only be entered with its name, so choose one that is hard to guess instead of SkiFun. The path from the laptop to the TV stays closed from outside.

`start.py` only introduces the devices to each other. If the direct path fails, the game state goes through `start.py` instead, but video and voice are missing. When devices from the internet take part, the browser asks a Google STUN server for its own address. This does not happen on a home network. Strict company or mobile networks need a TURN server, which you can add in a file called `net.json` next to `start.py`:

```json
{ "iceServers": [{ "urls": "stun:stun.example.org" }, { "urls": "turn:turn.example.org", "username": "name", "credential": "secret" }] }
```

A TV can take part and see and hear the others, but does not send video or voice itself. It is better to play on the laptop and connect it by HDMI.

## Playing on a Samsung TV

The TV shows the game while the laptop watches you with its webcam. Both must be on the same Wi-Fi.

1. Run `python3 start.py` on the laptop
2. Open `http://localhost:8080/camera` in Chrome on the laptop and click "Start camera"
3. Open the "Internet" app on the TV and enter the address shown on the laptop, for example `http://192.168.1.20:8080`

If the TV cannot connect, a firewall is usually blocking port 8080. On Ubuntu, run `sudo ufw allow 8080/tcp`. If the game stutters on the TV, play on the laptop and connect it to the TV by HDMI.

## Leaderboard

On the [website](https://manuelb.github.io/LibertySki/), every trail has its own public leaderboard, and a new one starts every month. **You do not have to do anything:** every run that reaches the finish gets there by itself, and your best one of the month stays. The list says which level it was and whether the camera was on. On Easy, the time for full points is more generous.

You appear as "Player" and five characters, for example "Player 3f2a9". They come from a [key pair](https://github.com/ManuelB/crypto-manager/blob/main/docs/adr/0011-player-keys.md) that your browser makes for you. In a game for two, both players have their own. If you like, choose a pseudonym on the result page. **Everyone on the internet can see it, so do not use your real name.** "Take me off the leaderboard" takes back everything that was added from your browser, and later runs stay away until you choose "Put me back on the leaderboard".

There is no server behind it. Results travel through public [Nostr](https://nostr.com) relays and can be forged; the game only sorts out impossible ones.

On your home network, the leaderboards are stored in `leaderboard.json` next to `start.py`.

## Privacy

**The game itself** has no accounts and no ads. Body detection runs in your browser, and the camera image stays on your device unless you join an online room. Nicknames, best results and settings are stored in your browser. The website is hosted by GitHub, which sees your IP address like any web host. What others can see in network mode is described under [Playing online together](#playing-online-together).

**Statistics** exist only on the [website](https://manuelb.github.io/LibertySki/), never with `start.py` or in copies of this repository. They use Google Analytics and the maker's own [Crypto Manager](https://github.com/ManuelB/crypto-manager), set up in [`game/js/analytics.js`](game/js/analytics.js). **They are the condition for playing on the website:** the first thing you see there is a question to a grown-up, and the game only opens after "Agree and play". Before that, nothing is loaded from Google Analytics, nothing is sent to Crypto Manager and no cookie is set. If you do not want statistics, [run the game yourself](#two-ways-to-play). The answer is stored in the browser. "Statistics: on" on the start screen takes you back to it, and "Turn off" takes your runs off the leaderboard, deletes the cookies, the IDs and the keys, and closes the game.

After you have agreed, Google Analytics receives:

| When | What |
|---|---|
| always | a random ID for this browser (two cookies, the ID expires after 180 days), the address of the game without anything after it, the website you came from (only its name), browser, device and operating system, language, screen size. Google derives a rough location from the IP address. |
| a run starts | one player, two players or network mode, and camera, touch or keyboard |
| a run is finished | trail, level, points, squats and seconds |
| a room is opened or joined | only that it happened, not the code |
| automatically, by Google | first visit, start of a session, time on the page and scrolling |

It never receives nicknames, room codes, camera images, body positions or leaderboard entries. Google signals, personalised ads and everything else related to ads are switched off. Google's script runs in an empty frame of its own, so it cannot read along in the game. [How Google uses information from sites that use its services](https://policies.google.com/technologies/partner-sites)

Crypto Manager receives:

| When | What |
|---|---|
| always | an ID made from your public key, playing time, kind of device, operating system, browser, language, the website you came from (only its name), and the wallet address from an affiliate link if you used one |
| before a run | the screens you see, how long loading and stepping back from the camera took, whether the camera worked, the gear you choose, trails you look at |
| a run starts | trail, level, one player, two players or network mode with the number of players, and camera, touch or keyboard |
| a run ends | points, seconds, squats, jumps, gates, top speed, frames per second. For an unfinished run, how far you got |
| other buttons | sound, opening a leaderboard, that you change your name (not the name itself), leaving or joining the leaderboard, entering a room (not its name) and why it failed |
| the game has an error | kind of error and line of code |

All of this is encrypted, and only the maker of the game can read it. Because statistics and leaderboard use the same key pair, the maker can see which leaderboard entry belongs to which visits; nobody else can. The statistics never contain names, room names, camera images or body positions. When the leaderboard became part of the question on 31 December 2026, it was asked again; earlier answers do not count any more.

**The public leaderboard** is loaded and filled as soon as somebody has agreed. An entry consists of your public key, a pseudonym if you have chosen one, trail, level, camera or not, points, time, squats and jumps, and everyone can read it. "Take me off the leaderboard" asks the relays to delete your entries, but somebody may have made copies. The secret key stays in your browser. If you delete the data of the browser, you are a new player.

Crypto Manager and the leaderboard use four public relays at a time, out of seven: nos.lol, relay.primal.net, nostr.mom, offchain.pub, relay.snort.social, nostr.bitcoiner.social and purplerelay.com. If one refuses, the next one takes over. They see your IP address and delete the data after about 100 days. The maker of the game keeps the statistics longer.

Google also processes its data in the U.S. The legal basis is your consent. Responsible for the website: Manuel Blechschmidt, contact through [GitHub issues](https://github.com/ManuelB/LibertySki/issues).

## Sources and licences

- Trails, lifts and elevation: OpenSkiMap.org, © OpenStreetMap contributors, [ODbL](https://opendatacommons.org/licenses/odbl/). The terrain between the data points is interpolated.
- Body detection: MediaPipe Pose (Google), Apache 2.0
- Introducing players to each other: Trystero 0.27.0 with noble-secp256k1, MIT
- Statistics and public leaderboard: [Crypto Manager SDK](https://github.com/ManuelB/crypto-manager) with nostr-tools (Unlicense), noble and scure (MIT). To update it, build it there and copy `dist/sdk/tracker.js` to `game/lib/crypto-manager.js`
- 3D: three.js r128, MIT. Font: Barlow, OFL.
- Characters: Microsoft Rocketbox, `Female_Child_01`, MIT, © 2020 Microsoft. Converted and recoloured.
- Trees, snow, rock and sky (`game/data/tex`): Poly Haven, CC0. Based on `fir_tree_01`, `bark_willow`, `snow_02`, `rock_boulder_dry` and `winter_lake_01`, baked into small textures.
- Music and sounds are synthesised in the browser, there are no sound files.

The licence texts are in [`licenses`](licenses). This is a private hobby project and is not affiliated with Liberty Mountain Resort.
