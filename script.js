(() => {
  const cells = [...document.querySelectorAll(".cell")];
  const status = document.getElementById("game-status");
  const statusText = document.getElementById("status-text");
  const createButton = document.getElementById("create-button");
  const joinButton = document.getElementById("join-button");
  const resetButton = document.getElementById("reset-button");
  const roomInput = document.getElementById("room-input");
  const inviteBox = document.getElementById("invite-box");
  const roomCode = document.getElementById("room-code");
  const copyButton = document.getElementById("copy-button");
  const connectionNote = document.getElementById("connection-note");
  const xPlayer = document.getElementById("player-x");
  const oPlayer = document.getElementById("player-o");
  const xPlayerName = document.getElementById("x-name");
  const opponentName = document.getElementById("opponent-name");
  const roundLabel = document.getElementById("round-label");
  const youWins = document.getElementById("you-wins");
  const friendWins = document.getElementById("friend-wins");
  const drawCount = document.getElementById("draw-count");
  const winningLines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
  ];

  let peer;
  let connection;
  let roomReady = false;
  let reconnectTimer = null;
  let reconnectDelay = 1000;
  let role = null;
  let symbol = null;
  let board = Array(9).fill("");
  let scores = { X: 0, O: 0, draws: 0 };
  let turn = "X";
  let round = 1;
  let finished = false;
  let pendingMove = false;

  function setStatus(message, kind = "") {
    statusText.textContent = message;
    status.classList.toggle("error", kind === "error");
    status.classList.toggle("success", kind === "success");
  }

  function getWinner(cellsToCheck) {
    for (const line of winningLines) {
      if (line.every((index) => cellsToCheck[index] && cellsToCheck[index] === cellsToCheck[line[0]])) {
        return { symbol: cellsToCheck[line[0]], line };
      }
    }
    return null;
  }

  function renderScores() {
    const yourSymbol = symbol || "X";
    const friendSymbol = yourSymbol === "X" ? "O" : "X";
    youWins.textContent = String(scores[yourSymbol]);
    friendWins.textContent = String(scores[friendSymbol]);
    drawCount.textContent = String(scores.draws);
  }

  function render() {
    const winner = getWinner(board);
    const isDraw = !winner && board.every(Boolean);
    cells.forEach((cell, index) => {
      const mark = board[index];
      cell.textContent = mark === "X" ? "×" : mark === "O" ? "○" : "";
      cell.classList.toggle("mark-x", mark === "X");
      cell.classList.toggle("mark-o", mark === "O");
      cell.classList.toggle("winning", Boolean(winner && winner.line.includes(index)));
      const positions = ["Top left", "Top center", "Top right", "Middle left", "Center", "Middle right", "Bottom left", "Bottom center", "Bottom right"];
      cell.setAttribute("aria-label", `${positions[index]}, ${mark ? `marked ${mark}` : "empty"}`);
      cell.disabled = !connection?.open || finished || Boolean(mark) || pendingMove || turn !== symbol;
    });

    xPlayer.classList.toggle("active", !finished && turn === "X");
    oPlayer.classList.toggle("active", !finished && turn === "O");
    resetButton.disabled = !connection?.open;
    roundLabel.textContent = `ROUND ${String(round).padStart(2, "0")}`;
    renderScores();

    if (winner) {
      finished = true;
      setStatus(winner.symbol === symbol ? "You win! Nicely played." : "Your friend wins this round.", "success");
    } else if (isDraw) {
      finished = true;
      setStatus("It's a draw! Good game.", "success");
    } else if (connection?.open) {
      setStatus(turn === symbol ? "Your turn — make a move." : "Your friend's turn.");
    }
  }

  function setGameState(state) {
    if (!state || !Array.isArray(state.board) || state.board.length !== 9 ||
        !state.board.every((mark) => mark === "" || mark === "X" || mark === "O") ||
        (state.turn !== "X" && state.turn !== "O") ||
        !Number.isInteger(state.round) || state.round < 1 ||
        (state.scores !== undefined &&
          (!state.scores || !Number.isInteger(state.scores.X) || state.scores.X < 0 ||
           !Number.isInteger(state.scores.O) || state.scores.O < 0 ||
           !Number.isInteger(state.scores.draws) || state.scores.draws < 0))) {
      setStatus("Received an invalid game update.", "error");
      return;
    }
    board = state.board.slice();
    scores = state.scores ? { ...state.scores } : { X: 0, O: 0, draws: 0 };
    turn = state.turn;
    round = state.round;
    finished = Boolean(getWinner(board) || board.every(Boolean));
    pendingMove = false;
    render();
  }

  function sendState() {
    connection.send({ type: "state", board, turn, round, scores });
  }

  function applyMove(index, mark = "X") {
    if (!Number.isInteger(index) || index < 0 || index > 8 || board[index] || finished || turn !== mark) {
      return;
    }
    board[index] = mark;
    turn = mark === "X" ? "O" : "X";
    const winner = getWinner(board);
    const isDraw = !winner && board.every(Boolean);
    if (winner) {
      scores[winner.symbol] += 1;
    } else if (isDraw) {
      scores.draws += 1;
    }
    finished = Boolean(winner || isDraw);
    sendState();
    render();
  }

  function showConnected() {
    createButton.disabled = true;
    joinButton.disabled = true;
    roomInput.disabled = true;
    connectionNote.textContent = "Connected directly to your friend. Your moves are synced live.";
    xPlayerName.textContent = role === "host" ? "You" : "Friend";
    opponentName.textContent = role === "host" ? "Friend" : "You";
    render();
  }

  function scheduleRoomReconnect() {
    if (role !== "host" || !roomReady || !peer || peer.destroyed || !peer.disconnected ||
        document.visibilityState !== "visible" || reconnectTimer) {
      return;
    }

    if (!connection?.open) {
      setStatus("Reconnecting to the room service...");
    }
    const delay = reconnectDelay;
    reconnectDelay = Math.min(reconnectDelay * 2, 15000);
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      if (roomReady && peer && !peer.destroyed && peer.disconnected) {
        peer.reconnect();
      }
    }, delay);
  }

  function abandonHostRoom(message) {
    roomReady = false;
    if (reconnectTimer) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    connection = null;
    if (peer && !peer.destroyed) peer.destroy();
    peer = null;
    inviteBox.hidden = true;
    roomCode.textContent = "";
    createButton.disabled = false;
    joinButton.disabled = false;
    roomInput.disabled = false;
    connectionNote.textContent = "Create a new room and share its fresh invite link.";
    render();
    setStatus(message, "error");
  }

  function handleConnection(conn) {
    connection = conn;
    conn.on("open", () => {
      if (connection !== conn) return;
      showConnected();
      if (role === "host") {
        sendState();
        setStatus("Friend connected. You play first.");
      } else {
        conn.send({ type: "ready" });
        setStatus("Connected! Waiting for the game to start.");
      }
    });
    conn.on("data", (message) => {
      if (connection !== conn) return;
      if (!message || typeof message !== "object") return;
      if (role === "host" && message.type === "move") {
        applyMove(message.index, "O");
      } else if (role === "guest" && message.type === "state") {
        setGameState(message);
      } else if (role === "guest" && message.type === "new-round") {
        setGameState(message);
      } else if (role === "host" && message.type === "new-round") {
        startNewRound();
      } else if (role === "host" && message.type === "ready") {
        sendState();
      }
    });
    conn.on("close", () => {
      if (connection !== conn) return;
      connection = null;
      connectionNote.textContent = "Your friend disconnected. Create a new room to play again.";
      setStatus("Connection lost.", "error");
      render();
    });
    conn.on("error", () => {
      setStatus("The connection was interrupted.", "error");
    });
  }

  function createGame() {
    if (!window.Peer) {
      setStatus("Could not load the online game service. Check your internet connection.", "error");
      return;
    }
    role = "host";
    symbol = "X";
    board = Array(9).fill("");
    scores = { X: 0, O: 0, draws: 0 };
    turn = "X";
    round = 1;
    finished = false;
    pendingMove = false;
    connection = null;
    xPlayerName.textContent = "You";
    opponentName.textContent = "Friend";
    roomCode.textContent = "";
    inviteBox.hidden = true;
    render();
    setStatus("Creating your room...");
    createButton.disabled = true;
    roomReady = false;
    reconnectDelay = 1000;
    peer = new Peer();
    peer.on("open", (id) => {
      const reconnecting = roomReady;
      roomReady = true;
      reconnectDelay = 1000;
      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      roomCode.textContent = id;
      inviteBox.hidden = false;
      if (!reconnecting || !connection?.open) {
        setStatus(reconnecting ? "Room reconnected. Your invite link is active again." : "Room ready. Share the invite link with your friend.");
        connectionNote.textContent = "Keep this page open while your friend joins. You are X and go first.";
      }
    });
    peer.on("disconnected", () => {
      if (!roomReady) return;
      if (!connection?.open) {
        setStatus("Room connection paused. Reconnecting when this page is active...");
      }
      scheduleRoomReconnect();
    });
    peer.on("connection", (conn) => {
      if (connection?.open) {
        conn.close();
        return;
      }
      handleConnection(conn);
    });
    peer.on("error", (error) => {
      if (role === "host" && roomReady) {
        if (error.type === "network" || error.type === "server-error" ||
            error.type === "socket-error" || error.type === "socket-closed") {
          if (!connection?.open) {
            setStatus("Room connection interrupted. Reconnecting...");
          }
          scheduleRoomReconnect();
          return;
        }
        abandonHostRoom("The room could not reconnect. Create a new room and share its fresh link.");
        return;
      }
      if (error.type === "unavailable-id") {
        setStatus("Could not create a room. Please try again.", "error");
      } else if (error.type === "network" || error.type === "server-error") {
        setStatus("Unable to reach the online game service.", "error");
      } else {
        setStatus(`Room error: ${error.type || "unknown error"}.`, "error");
      }
      if (peer && !peer.destroyed) peer.destroy();
      peer = null;
      createButton.disabled = false;
    });
  }

  function joinGame() {
    const roomValue = roomInput.value.trim();
    let roomId = roomValue;
    const queryIndex = roomValue.indexOf("?");
    if (queryIndex !== -1) {
      const query = roomValue.slice(queryIndex + 1).split("#", 1)[0];
      roomId = new URLSearchParams(query).get("join") || roomValue;
    }
    if (!roomId) {
      setStatus("Enter your friend's room code to join.", "error");
      roomInput.focus();
      return;
    }
    if (!window.Peer) {
      setStatus("Could not load the online game service. Check your internet connection.", "error");
      return;
    }
    role = "guest";
    symbol = "O";
    setStatus("Connecting to your friend...");
    createButton.disabled = true;
    joinButton.disabled = true;
    peer = new Peer();
    peer.on("open", () => {
      handleConnection(peer.connect(roomId, { reliable: true }));
    });
    peer.on("error", (error) => {
      setStatus(error.type === "peer-unavailable"
        ? "Room is offline or the code expired. Ask the host to keep their game open and share a fresh code."
        : "Couldn't connect. Please check the room code and try again.", "error");
      if (peer && !peer.destroyed) peer.destroy();
      peer = null;
      connection = null;
      createButton.disabled = false;
      joinButton.disabled = false;
      render();
    });
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") scheduleRoomReconnect();
  });
  window.addEventListener("online", scheduleRoomReconnect);

  function startNewRound() {
    board = Array(9).fill("");
    round += 1;
    turn = round % 2 === 0 ? "O" : "X";
    finished = false;
    pendingMove = false;
    sendState();
    render();
  }

  cells.forEach((cell) => {
    cell.addEventListener("click", () => {
      const index = Number(cell.dataset.index);
      if (!connection?.open || finished || board[index] || turn !== symbol || pendingMove) return;
      if (role === "host") {
        applyMove(index);
      } else {
        pendingMove = true;
        connection.send({ type: "move", index });
        render();
      }
    });
  });

  createButton.addEventListener("click", createGame);
  joinButton.addEventListener("click", joinGame);
  roomInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") joinGame();
  });
  resetButton.addEventListener("click", () => {
    if (!connection?.open) return;
    if (role === "host") {
      startNewRound();
    } else {
      connection.send({ type: "new-round" });
    }
  });
  copyButton.addEventListener("click", async () => {
    const inviteUrl = new URL(window.location.href);
    inviteUrl.searchParams.set("join", roomCode.textContent);
    try {
      await navigator.clipboard.writeText(inviteUrl.href);
      copyButton.textContent = "Copied!";
      window.setTimeout(() => {
        copyButton.textContent = "Copy invite link";
      }, 1800);
    } catch (error) {
      setStatus("Couldn't copy automatically. Share the room code instead.", "error");
    }
  });

  const inviteId = new URLSearchParams(window.location.search).get("join");
  if (inviteId) {
    roomInput.value = inviteId;
    joinGame();
  }
  render();
})();
