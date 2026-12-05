const createPanel = document.getElementById("create-panel");
const boardPanel = document.getElementById("board-panel");
const statusEl = document.getElementById("status");
const postsEl = document.getElementById("posts");

let currentBoardId = null;
let currentBoard = null;

function showStatus(message, isError) {
  statusEl.textContent = message || "";
  statusEl.classList.toggle("error", !!isError);
}

async function api(path, options) {
  const res = await fetch(path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ("Request failed: " + res.status));
  return data;
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

function renderBoard() {
  document.getElementById("board-title").textContent = currentBoard.name;
  document.getElementById("board-code").textContent =
    "Board code: " + currentBoard.id;
  const link = window.location.origin + "/?board=" + currentBoard.id;
  document.getElementById("share-link").value = link;
}

function renderPosts() {
  const posts = currentBoard.posts || [];
  if (posts.length === 0) {
    postsEl.innerHTML =
      '<p class="muted">No standups yet. Be the first to post today.</p>';
    return;
  }
  const byDay = {};
  posts.forEach((post) => {
    (byDay[post.day] = byDay[post.day] || []).push(post);
  });
  const days = Object.keys(byDay).sort().reverse();
  postsEl.innerHTML = days
    .map((day) => {
      const cards = byDay[day]
        .map((post) => {
          const blocked = post.blockers && post.blockers.trim() !== "";
          return (
            '<article class="post' + (blocked ? " blocked" : "") + '">' +
            '<div class="post-head"><strong>' + esc(post.name) + "</strong>" +
            '<button type="button" class="delete" data-id="' + post.id + '" data-name="' + esc(post.name) + '">Delete</button></div>' +
            "<p><span class='label'>Yesterday:</span> " + esc(post.yesterday) + "</p>" +
            "<p><span class='label'>Today:</span> " + esc(post.today) + "</p>" +
            (blocked
              ? "<p class='blockers'><span class='label'>Blocker:</span> " + esc(post.blockers) + "</p>"
              : "") +
            "</article>"
          );
        })
        .join("");
      return (
        '<h4 class="day-heading">' + esc(day) + "</h4>" + cards
      );
    })
    .join("");
}

function showBoard(board) {
  currentBoardId = board.id;
  currentBoard = board;
  createPanel.classList.add("hidden");
  boardPanel.classList.remove("hidden");
  renderBoard();
  renderPosts();
}

async function loadBoard(id) {
  showStatus("Loading board...");
  try {
    const board = await api("/api/get-board?id=" + encodeURIComponent(id));
    showBoard(board);
    showStatus("");
    const url = new URL(window.location.href);
    url.searchParams.set("board", board.id);
    window.history.replaceState(null, "", url);
  } catch (err) {
    showStatus("Could not load that board: " + err.message, true);
  }
}

document.getElementById("create-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = document.getElementById("board-name").value.trim();
  if (!name) return;
  showStatus("Creating board...");
  try {
    const board = await api("/api/create-board", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    showBoard({ id: board.id, name: board.name, posts: [] });
    showStatus("Board created. Share the link with your team!");
  } catch (err) {
    showStatus(err.message, true);
  }
});

document.getElementById("post-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = document.getElementById("post-name").value.trim();
  const yesterday = document.getElementById("post-yesterday").value.trim();
  const today = document.getElementById("post-today").value.trim();
  const blockers = document.getElementById("post-blockers").value.trim();
  showStatus("Posting...");
  try {
    const post = await api("/api/add-post", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        boardId: currentBoardId,
        name,
        yesterday,
        today,
        blockers,
      }),
    });
    currentBoard.posts.unshift(post);
    currentBoard.posts.sort((a, b) =>
      a.day === b.day
        ? a.createdAt.localeCompare(b.createdAt)
        : b.day.localeCompare(a.day)
    );
    renderPosts();
    document.getElementById("post-yesterday").value = "";
    document.getElementById("post-today").value = "";
    document.getElementById("post-blockers").value = "";
    showStatus("Standup posted.");
  } catch (err) {
    showStatus(err.message, true);
  }
});

postsEl.addEventListener("click", async (event) => {
  const button = event.target.closest(".delete");
  if (!button) return;
  const postId = Number(button.dataset.id);
  const author = button.dataset.name;
  const name = window.prompt(
    "Type your name to delete this post (only the author can delete it):"
  );
  if (name === null) return;
  showStatus("Deleting...");
  try {
    await api("/api/delete-post", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ boardId: currentBoardId, postId, name: name.trim() }),
    });
    currentBoard.posts = currentBoard.posts.filter((p) => p.id !== postId);
    renderPosts();
    showStatus("Post deleted.");
  } catch (err) {
    showStatus(err.message, true);
  }
});

document.getElementById("refresh").addEventListener("click", () => {
  if (currentBoardId) loadBoard(currentBoardId);
});

document.getElementById("copy-link").addEventListener("click", async () => {
  const input = document.getElementById("share-link");
  try {
    await navigator.clipboard.writeText(input.value);
    showStatus("Link copied.");
  } catch {
    input.select();
    showStatus("Select the link and copy it manually.");
  }
});

const params = new URLSearchParams(window.location.search);
if (params.get("board")) {
  loadBoard(params.get("board"));
}
