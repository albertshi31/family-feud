(() => {
  console.log("App.js loaded");
  console.log("Admin flag (initial):", window.__FFV_ADMIN__);
  
  const socket = io();

  // Check admin flag - it might be set after this script loads
  function checkAdmin() {
    return !!window.__FFV_ADMIN__;
  }
  
  let isAdmin = checkAdmin();
  console.log("isAdmin (initial):", isAdmin);

  // querySelector shortcut
  function qs(id) {
    return document.getElementById(id);
  }

  // create question card
  function createQuestionCard(index, existing) {
    const wrapper = document.createElement("div");
    wrapper.className = "question-card";
    wrapper.dataset.index = index;

    const questionInput = document.createElement("input");
    questionInput.className = "question-input";
    questionInput.placeholder = `Question ${index + 1}`;
    questionInput.value = existing?.question || "";

    const answersGrid = document.createElement("div");
    answersGrid.className = "answers-grid";

    const answers = existing?.answers || new Array(8).fill(null);
    answers.forEach((ans, i) => {
      const row = document.createElement("div");
      row.className = "answer-row";

      const text = document.createElement("input");
      text.type = "text";
      text.placeholder = `Answer ${i + 1}`;
      text.value = ans?.text || "";

      const pts = document.createElement("input");
      pts.type = "number";
      pts.placeholder = "Pts";
      pts.value = ans?.points ?? "";

      row.appendChild(text);
      row.appendChild(pts);
      answersGrid.appendChild(row);
    });

    wrapper.appendChild(questionInput);
    wrapper.appendChild(answersGrid);
    return wrapper;
  }

  function collectQuestionsPayload() {
    const container = qs("questions-container");
    if (!container) return [];
    const cards = Array.from(container.querySelectorAll(".question-card"));
    return cards.map((card) => {
      const question = card.querySelector(".question-input").value;
      const answers = [];
      card.querySelectorAll(".answer-row").forEach((row) => {
        const [txt, pts] = row.querySelectorAll("input");
        answers.push({ text: txt.value, points: pts.value });
      });
      return { question, answers };
    });
  }

  function renderQuestionCards(questions) {
    const container = qs("questions-container");
    if (!container) return;

    container.innerHTML = "";
    const cards = questions.length ? questions : [null];
    cards.forEach((question, idx) => {
      container.appendChild(createQuestionCard(idx, question));
    });
  }

  function renderFromState(state) {
    if (isAdmin) {
      renderAdmin(state);
    }
    renderPlayer(state);
  }

  all_questions = [];
  
  // render admin UI
  function renderAdmin(state) {
    const { teams, questions, current_question_index, strikes, round_points, buzzing_enabled } = state;

    // Update buzzing status
    const buzzStatusText = qs("buzz-status-text");
    if (buzzStatusText) {
      buzzStatusText.textContent = buzzing_enabled ? "Enabled" : "Disabled";
      buzzStatusText.style.color = buzzing_enabled ? "#10b981" : "#ef4444";
    }

    const qSelect = qs("current-question-select");
    if (qSelect) {
      qSelect.innerHTML = "";
      questions.forEach((q, idx) => {
        const opt = document.createElement("option");
        opt.value = String(idx);
        opt.textContent = `${idx + 1}. ${q.question}`;
        if (idx === current_question_index) opt.selected = true;
        qSelect.appendChild(opt);
      });
    }

    // live answers
    const liveAnswers = qs("live-answers");
    if (liveAnswers && questions[current_question_index]) {
      liveAnswers.innerHTML = "";
      questions[current_question_index].answers.forEach((a, idx) => {
        const btn = document.createElement("button");
        btn.className = "btn small ghost";
        btn.textContent = a.revealed ? `${idx + 1}. ${a.text} (${a.points})` : `${idx + 1}`;
        btn.disabled = a.revealed;
        btn.addEventListener("click", () => {
          // client: fetch /api/admin/reveal_answer --> server: POST /api/admin/reveal_answer
          fetch("/api/admin/reveal_answer", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ index: idx }),
          });
        });
        liveAnswers.appendChild(btn);
      });
    }

    if (qs("round-points")) qs("round-points").textContent = String(round_points ?? 0);
    if (qs("strike-count")) qs("strike-count").textContent = String(strikes ?? 0);

    const tForm = document.getElementById("teams-form");
    if (tForm && teams?.length >= 2) {
      tForm.team1_name.value = teams[0].name || "";
      tForm.team2_name.value = teams[1].name || "";
      tForm.team1_score.value = teams[0].score ?? 0;
      tForm.team2_score.value = teams[1].score ?? 0;
    }
  }

  async function loadAdminState() {
    const response = await fetch("/api/admin/state");
    if (!response.ok) {
      throw new Error(`Unable to load admin state: ${response.status}`);
    }

    const payload = await response.json();
    if (!payload.state) return;

    renderQuestionCards(payload.state.raw_questions || []);
    renderAdmin(payload.state);
  }

  // render player UI
  function renderPlayer(state) {
    const { teams, questions, current_question_index, strikes, round_points } = state;

    const q = questions[current_question_index];
    const qTextEl = qs("player-question-text");
    if (qTextEl) {
      qTextEl.textContent = q ? q.question : "Waiting for host...";
    }

    const ansWrap = qs("player-answers");
    if (ansWrap) {
      ansWrap.innerHTML = "";
      if (q) {
        q.answers.forEach((a, idx) => {
          const tile = document.createElement("div");
          tile.className = "answer-tile" + (a.revealed ? " revealed" : "");

          const label = document.createElement("div");
          label.className = "answer-label";
          label.textContent = idx + 1;

          const text = document.createElement("div");
          text.className = "answer-text";
          text.textContent = a.revealed ? a.text : "";

          const pts = document.createElement("div");
          pts.className = "answer-points";
          pts.textContent = a.revealed ? a.points : "";

          tile.appendChild(label);
          tile.appendChild(text);
          tile.appendChild(pts);
          ansWrap.appendChild(tile);
        });
      }
    }

    const scoresEl = qs("player-scores");
    if (scoresEl) {
      scoresEl.innerHTML = "";
      (teams || []).forEach((t) => {
        const pill = document.createElement("div");
        pill.className = "score-pill";
        const name = document.createElement("span");
        name.textContent = t.name;
        const score = document.createElement("span");
        score.className = "score";
        score.textContent = t.score;
        pill.appendChild(name);
        pill.appendChild(score);
        scoresEl.appendChild(pill);
      });
    }

    if (qs("player-round-points")) {
      qs("player-round-points").textContent = String(round_points ?? 0);
    }
    if (qs("player-strikes")) {
      qs("player-strikes").textContent = String(strikes ?? 0);
    }

    // Update buzz button state
    const buzzBtn = qs("buzz-in-btn");
    if (buzzBtn) {
      buzzBtn.disabled = !state.buzzing_enabled;
      if (state.buzzing_enabled) {
        buzzBtn.classList.add("enabled");
      } else {
        buzzBtn.classList.remove("enabled");
      }
    }
  }

  // sounds
  const sounds = {
    clap: new Audio("/static/sounds/extras/clap.mp3"),

    face_off_intro: new Audio("/static/sounds/face_off/intro.mp3"),
    face_off_buzz_in: new Audio("/static/sounds/face_off/buzz_in.mp3"),
    
    face_off_correct_ans: new Audio("/static/sounds/face_off/correct_ans.mp3"),
    face_off_strike: new Audio("/static/sounds/face_off/strike.mp3"),
    face_off_duplicate_ans: new Audio("/static/sounds/face_off/duplicate_ans.mp3"),
    face_off_reveal: new Audio("/static/sounds/face_off/reveal.mp3"),

    fast_money_you_said: new Audio("/static/sounds/fast_money/you_said.mp3"),
    fast_money_intro: new Audio("/static/sounds/fast_money/intro.mp3"),
    fast_money_ding: new Audio("/static/sounds/fast_money/ding.mp3"),
  };

  current_sound = null;
  
  function playSound(name) {
    const sound = sounds[name];
    if (!sound) {
      console.warn(`Sound not found: ${name}`);
      return;
    }

    if (current_sound && !current_sound.paused) {
      current_sound.pause();
      current_sound.currentTime = 0;
    }
  
    current_sound = sound;
    sound.currentTime = 0;
    sound.play();
  }

  // Make playSound globally accessible for inline onclick handlers
  window.playSound = playSound;

  // server: socket.io broadcast state --> client: socket.on state update
  socket.on("state_update", (payload) => {
    const { state, sound } = payload;
    if (state) renderFromState(state);
    if (sound) playSound(sound);
  });

  // if Admin - check again when DOM is ready since the flag might be set after script loads
  const initAdmin = () => {
    // Re-check admin flag now that scripts block has run
    isAdmin = checkAdmin();
    console.log("Admin flag (after DOM ready):", window.__FFV_ADMIN__);
    console.log("isAdmin (after DOM ready):", isAdmin);
    
    if (!isAdmin) {
      console.log("Not admin mode, skipping admin UI setup");
      return;
    }
    
    console.log("Admin mode active, setting up admin UI");
    console.log("Initializing admin UI");
      
      // search for questions-container in admin.html
      const qContainer = qs("questions-container");
      console.log("Questions container:", qContainer);
      
      if (qContainer) {
        if (qContainer.children.length === 0) {
          renderQuestionCards([]);
          console.log("Created initial question card");
        }
      } else {
        console.error("questions-container not found!");
      }

      // search for add-question button in admin.html
      const addBtn = qs("add-question");
      console.log("Add question button:", addBtn);
      
      // add question button click event listener
      if (addBtn) {
        console.log("Add question button found, attaching listener");
        addBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          console.log("Add question button clicked!");
          
          if (!qContainer) {
            console.error("Cannot add question: container not found");
            return;
          }
          
          console.log("Container found, creating question card");
          // add question card to questions-container
          const idx = qContainer.querySelectorAll(".question-card").length;
          console.log(`Creating question card ${idx + 1}`);
          const newCard = createQuestionCard(idx);
          console.log("Question card created:", newCard);
          qContainer.appendChild(newCard);
          console.log(`Added question card ${idx + 1} to container`);
          // Scroll the new card into view
          newCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
      } else {
        console.error("add-question button not found!");
      }

      // push questions to game
      const pushBtn = qs("push-questions");
      if (pushBtn) {
        console.log("Push questions button found, attaching listener");
        pushBtn.addEventListener("click", () => {
          const tForm = document.getElementById("teams-form");
          const payload = {
            teams: [
              {
                name: tForm.team1_name.value || "Team 1",
                score: tForm.team1_score.value || 0,
              },
              {
                name: tForm.team2_name.value || "Team 2",
                score: tForm.team2_score.value || 0,
              },
            ],
            questions: collectQuestionsPayload(),
          };
          fetch("/api/admin/setup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
        });
      }

      // save setup
      const saveSetupBtn = qs("save-setup");
      if (saveSetupBtn) {
        saveSetupBtn.addEventListener("click", () => {
          const tForm = document.getElementById("teams-form");
          const teams = [
            {
              name: tForm.team1_name.value || "Team 1",
              score: tForm.team1_score.value || 0,
            },
            {
              name: tForm.team2_name.value || "Team 2",
              score: tForm.team2_score.value || 0,
            },
          ];
          fetch("/api/admin/setup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ teams, questions: collectQuestionsPayload() }),
          });
        });
      }

      // use question
      const useQBtn = qs("use-question");
      if (useQBtn) {
        useQBtn.addEventListener("click", () => {
          const sel = qs("current-question-select");
          if (!sel) return;
          fetch("/api/admin/set_question", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ index: Number(sel.value || 0) }),
          });
        });
      }

      // add strike
      const strikeBtn = qs("strike-btn");
      if (strikeBtn) {
        strikeBtn.addEventListener("click", () => {
          fetch("/api/admin/strike", { method: "POST" });
        });
      }

      // clear strikes 
      const clearStrikesBtn = qs("clear-strikes-btn");
      if (clearStrikesBtn) {
        clearStrikesBtn.addEventListener("click", () => {
          fetch("/api/admin/clear_strikes", { method: "POST" });
        });
      }

      // award round to team
      document.querySelectorAll("[data-award-team]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.getAttribute("data-award-team"));
          fetch("/api/admin/award_round", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ team_index: idx }),
          });
        });
      });

      // soundboard buttons
      document.querySelectorAll("[data-sound]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const kind = btn.getAttribute("data-sound");
          fetch("/api/admin/sound", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kind }),
          });
        });
      });

      // Enable/disable buzzing buttons
      const enableBuzzBtn = qs("enable-buzz-btn");
      if (enableBuzzBtn) {
        enableBuzzBtn.addEventListener("click", () => {
          fetch("/api/admin/enable_buzzing", { method: "POST" });
        });
      }

      const disableBuzzBtn = qs("disable-buzz-btn");
      if (disableBuzzBtn) {
        disableBuzzBtn.addEventListener("click", () => {
          fetch("/api/admin/disable_buzzing", { method: "POST" });
        });
      }

      loadAdminState().catch((error) => {
        console.error("Failed to hydrate admin state", error);
      });
    };

    // Player-side buzz in button
    if (!isAdmin) {
      const buzzBtn = qs("buzz-in-btn");
      if (buzzBtn) {
        buzzBtn.addEventListener("click", () => {
          if (!buzzBtn.disabled) {
            socket.emit("buzz_in");
            buzzBtn.disabled = true; // Disable after buzzing
            playSound("face_off_buzz_in");
          }
        });
      }
    }

    // Listen for buzz notifications (admin only)
    if (isAdmin) {
      socket.on("buzz_notification", () => {
        const notification = qs("buzz-notification");
        if (notification) {
          notification.style.display = "block";
          playSound("buzzer");
          // Auto-hide after 5 seconds
          setTimeout(() => {
            notification.style.display = "none";
          }, 5000);
        }
      });
    }
    
    // Run immediately if DOM is ready, otherwise wait
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initAdmin);
    } else {
      // Small delay to ensure scripts block has run
      setTimeout(initAdmin, 0);
    }
  }
)();

