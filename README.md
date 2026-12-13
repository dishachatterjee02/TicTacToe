# Tic Tac Toe — Play with a friend

A no-build, static Tic Tac Toe game made with HTML, CSS, and JavaScript. Two players connect directly in their browsers with PeerJS, so you can host the site on GitHub Pages without running your own game server.

The session scoreboard tracks each player's wins and draws. Scores are shared with both players and remain through rematches in the same room. The first move alternates between players each round.

## Play locally

Open `index.html` in a browser. For online play, both players need internet access and the PeerJS service must be reachable.

## Publish on GitHub Pages

1. Push `index.html`, `style.css`, and `script.js` to a GitHub repository.
2. In the repository, open **Settings → Pages**.
3. Choose the branch and folder containing `index.html`, then save.
4. Open the published site and select **Create a game**. Keep the host page open while your friend joins. Mobile browsers may pause it in the background; when you return, wait for the room to reconnect before your friend retries the invite. Closing or refreshing the host page ends the room.
5. Copy the invite link and send it to your friend. Opening the link automatically starts joining your room. They can also enter the room code or paste the full invite link into the **Join** field.

The site loads PeerJS from jsDelivr and uses the public PeerJS signaling service to establish a WebRTC connection. Gameplay is sent directly between the two browsers. The public signaling service and external CDN are dependencies; GitHub Pages itself does not provide multiplayer connections or relay servers.
