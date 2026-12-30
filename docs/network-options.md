# Network mode on GitHub Pages: three peer-to-peer options

Status: decided in December 2026. We chose option 1, Trystero with Nostr. It is built into [`game/js/p2p.js`](../game/js/p2p.js).

## The problem

In network mode, video, voice and game state already travel directly between the players over WebRTC. Before two browsers can talk directly, they have to find each other once and swap connection details. This step is called signalling. At home `start.py` does it, but GitHub Pages only serves files and cannot run a server.

So only the introduction needs a replacement. The race, the video tiles and the voice chat stay as they are.

## At a glance

| | 1. Trystero | 2. PeerJS | 3. Invitation codes by hand |
|---|---|---|---|
| How players find each other | public relays run by many different operators | one public server run by the PeerJS project | players send each other codes, for example by chat |
| Joining a room | link or eight-character code | link or eight-character code | two long codes per guest, one in each direction |
| Depends on | several relays at once, 5 by default | a single server | nobody |
| Measured time to connect* | 0.7 s (Nostr), 0.4 s (BitTorrent), 0.9 s (MQTT) | 0.6 s | as long as the players need to copy and paste |
| Extra download | about 57 KB | about 20 KB | none |
| Account or cost | none | none | none |
| Licence | MIT | MIT | our own code |

\* Median of five attempts on 29 December 2026, two separate Chrome sessions on the same computer. This shows how fast the introduction works, not how well it gets through different home routers.

## 1. Trystero

[Trystero](https://github.com/dmotz/trystero) is a library that uses existing public networks to introduce browsers to each other. By default this is Nostr. BitTorrent trackers and MQTT brokers work the same way and can be swapped in.

**Pros**

- No single point of failure. If one relay is down, the others still introduce the players.
- Connection details are encrypted before they reach a relay. Relays only see scrambled room names.
- All players are equal, so a room survives when the person who opened it leaves.
- Actively developed, latest release in November 2026.

**Cons**

- The relays belong to strangers and come without any guarantee.
- Still before version 1.0, so updates can break things. We would pin one version and ship it with the game.
- With Nostr, devices whose clock is more than about a minute off [cannot connect](https://github.com/dmotz/trystero/issues/219) (open issue, December 2026).
- Our code has to agree on host and player colours without a server, which is more work than option 2.

## 2. PeerJS

[PeerJS](https://peerjs.com) is a widely used WebRTC library. Its project runs a free public server that introduces browsers to each other.

**Pros**

- Simple and mature, with many examples.
- Closest to what we have. The browser of the person who opens the room takes over the job of `start.py`.
- We could run the same open-source server ourselves later without changing the game.

**Cons**

- One server for everyone. If it is down, nobody can join. Users reported outages in [2021](https://github.com/peers/peerjs/issues/851) and [2022](https://github.com/peers/peerjs/issues/941).
- No published limits or uptime promise. The project suggests running your own server for production.
- New players can only join while the host is there, unless we add a handover.
- The last release is from June 2025.
- It ships with relay (TURN) servers for difficult networks, but they did not connect in our test.

## 3. Invitation codes by hand

This uses plain WebRTC without any library or introduction service. The host sends a guest an invitation link, the guest sends an answer code back, and the host pastes it in. Once a guest is connected, the host's browser introduces them to the other guests automatically.

**Pros**

- No third party for the introduction, so nothing that can be switched off.
- The most private option.
- No extra download and no dependency to maintain.

**Cons**

- Awkward. A full room of five needs four invitations and four answers.
- Each code is about 750 characters long and works for one guest only.
- The host has to keep the page open the whole time. Anyone who loses the connection needs a new invitation.
- Not realistic on a TV, and hard for children to do alone.

## What applies to all three

- **Strict networks:** some mobile, company and school networks block direct connections. Trystero's documentation puts this at [roughly 10 to 15 percent](https://github.com/dmotz/trystero/blob/main/docs/troubleshooting.md) of connections. Those players need a TURN server, whichever option we choose. On GitHub Pages there is also no `start.py` to carry the game state as a fallback.
- **STUN:** browsers ask a public STUN server, for example Google's, for their own address. That server sees the IP address.
- **IP addresses:** players in a room connect directly and can therefore see each other's IP address.
- **Room code:** anyone who has the code or link can join. Only share it with people you know.
- **Longer codes:** with `start.py` a code has six characters, because the server slows down guessing. Public relays could try out codes on their own computers, so rooms without `start.py` use eight characters and a deliberately slow key derivation.
- **`start.py` stays:** at home and for the TV, network mode keeps working as it does today.

## Recommendation

**Option 1, Trystero with Nostr.** Joining is as easy as today, and it is the only one of the convenient options that does not depend on a single server. BitTorrent is a ready alternative if Nostr causes trouble.

Option 2 is the better choice if a small and simple change matters more than resilience. Option 3 makes sense only if no outside service may be involved at all.
