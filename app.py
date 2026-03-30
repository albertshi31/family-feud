import json
import os
from flask import Flask, render_template, request, redirect, url_for, jsonify, session
from flask_socketio import SocketIO, emit
from functools import wraps


app = Flask(__name__)
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "dev-secret")
socketio = SocketIO(app, cors_allowed_origins="*")
STATE_FILE = os.path.join(app.root_path, "game_state.json")

# Admin credentials (use environment variables in production)
ADMIN_USERNAME = os.environ.get("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "password")


def normalize_teams(teams):
    if len(teams) < 2:
        return [
            {"name": "Team A", "score": 0},
            {"name": "Team B", "score": 0},
        ]

    normalized = []
    for i, team in enumerate(teams[:2]):
        normalized.append(
            {
                "name": (team.get("name") or f"Team {i + 1}").strip() or f"Team {i + 1}",
                "score": int(team.get("score", 0) or 0),
            }
        )
    return normalized


def normalize_questions(questions):
    normalized_questions = []
    for q in questions:
        text = (q.get("question") or "").strip()
        answers = q.get("answers") or []
        norm_answers = []
        for a in answers:
            if not a.get("text"):
                continue
            norm_answers.append(
                {"text": a["text"].strip(), "points": int(a.get("points", 0) or 0)}
            )
        if text and norm_answers:
            normalized_questions.append({"question": text, "answers": norm_answers})
    return normalized_questions


def admin_required(f):
    """Decorator to require admin authentication"""
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not session.get("admin_logged_in"):
            return jsonify({"ok": False, "error": "Authentication required"}), 401
        return f(*args, **kwargs)
    return decorated_function


# GameState class 
class GameState:
    def __init__(self):
        self.reset()

    def reset(self):
        self.teams = normalize_teams([])
        self.current_question_index = 0
        self.questions = []
        self.revealed_answers = set()
        self.strikes = 0
        self.round_points = 0
        self.faceoff_team = 0  # which team is currently playing
        self.buzzing_enabled = False  # admin can enable/disable buzzing

    def to_public_dict(self):
        return {
            "teams": self.teams,
            "current_question_index": self.current_question_index,
            "questions": [
                {
                    "question": q["question"],
                    "answers": [
                        {
                            "text": a["text"] if idx in self.revealed_answers else "",
                            "points": a["points"] if idx in self.revealed_answers else 0,
                            "revealed": idx in self.revealed_answers,
                        }
                        for idx, a in enumerate(q["answers"])
                    ],
                }
                for q in self.questions
            ],
            "revealed_answers": list(self.revealed_answers),
            "strikes": self.strikes,
            "round_points": self.round_points,
            "faceoff_team": self.faceoff_team,
            "buzzing_enabled": self.buzzing_enabled,
        }

    def to_admin_dict(self):
        return {
            **self.to_public_dict(),
            "raw_questions": self.questions,
        }

    def to_storage_dict(self):
        return {
            "teams": self.teams,
            "current_question_index": self.current_question_index,
            "questions": self.questions,
            "revealed_answers": sorted(self.revealed_answers),
            "strikes": self.strikes,
            "round_points": self.round_points,
            "faceoff_team": self.faceoff_team,
            "buzzing_enabled": self.buzzing_enabled,
        }

    def load_from_dict(self, data):
        self.reset()
        self.teams = normalize_teams(data.get("teams") or [])
        self.questions = normalize_questions(data.get("questions") or [])

        if self.questions:
            max_question_index = len(self.questions) - 1
            self.current_question_index = min(
                max(int(data.get("current_question_index", 0) or 0), 0),
                max_question_index,
            )
            max_answer_index = len(
                self.questions[self.current_question_index]["answers"]
            ) - 1
        else:
            self.current_question_index = 0
            max_answer_index = -1

        self.revealed_answers = {
            idx
            for idx in (int(value) for value in (data.get("revealed_answers") or []))
            if 0 <= idx <= max_answer_index
        }
        self.strikes = min(max(int(data.get("strikes", 0) or 0), 0), 3)
        self.round_points = max(int(data.get("round_points", 0) or 0), 0)

        faceoff_team = int(data.get("faceoff_team", 0) or 0)
        self.faceoff_team = faceoff_team if 0 <= faceoff_team < len(self.teams) else 0
        self.buzzing_enabled = bool(data.get("buzzing_enabled", False))


def save_game_state():
    with open(STATE_FILE, "w", encoding="utf-8") as f:
        json.dump(game_state.to_storage_dict(), f, indent=2)


def load_game_state():
    if not os.path.exists(STATE_FILE):
        return

    try:
        with open(STATE_FILE, "r", encoding="utf-8") as f:
            game_state.load_from_dict(json.load(f))
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        print(f"Unable to load saved game state: {exc}")


# Create the game state
game_state = GameState()
load_game_state()

# broadcast the state to all clients
def broadcast_state(extra=None):
    payload = {"state": game_state.to_public_dict()}
    if extra:
        payload.update(extra)
    socketio.emit("state_update", payload)


@app.route("/")
def index():
    return redirect(url_for("player_view"))


@app.route("/player")
def player_view():
    return render_template("player.html")


@app.route("/admin")
def admin_view():
    if not session.get("admin_logged_in"):
        return redirect(url_for("admin_login"))
    return render_template("admin.html")


@app.route("/admin/login", methods=["GET", "POST"])
def admin_login():
    if request.method == "POST":
        username = request.form.get("username", "")
        password = request.form.get("password", "")
        
        if username == ADMIN_USERNAME and password == ADMIN_PASSWORD:
            session["admin_logged_in"] = True
            return redirect(url_for("admin_view"))
        else:
            return render_template("login.html", error="Invalid username or password")
    
    return render_template("login.html")


@app.route("/admin/logout")
def admin_logout():
    session.pop("admin_logged_in", None)
    return redirect(url_for("admin_login"))


@app.post("/api/admin/setup")
@admin_required
def admin_setup():
    data = request.json or {}
    print(data)
    teams = data.get("teams") or []
    questions = data.get("questions") or []

    game_state.reset()

    game_state.teams = normalize_teams(teams)
    game_state.questions = normalize_questions(questions)

    # broadcast the state to all clients
    save_game_state()
    broadcast_state()
    return jsonify({"ok": True, "state": game_state.to_admin_dict()})


@app.get("/api/admin/state")
@admin_required
def admin_state():
    return jsonify({"state": game_state.to_admin_dict()})


# set question
@app.post("/api/admin/set_question")
@admin_required
def set_question():
    data = request.json or {}
    idx = int(data.get("index", 0))
    if 0 <= idx < len(game_state.questions):
        game_state.current_question_index = idx
        game_state.revealed_answers = set()
        game_state.strikes = 0
        game_state.round_points = 0
        save_game_state()
        broadcast_state()
        return jsonify({"ok": True, "state": game_state.to_admin_dict()})
    return jsonify({"ok": False, "error": "Invalid question index"}), 400


# reveal answer 
@app.post("/api/admin/reveal_answer")
@admin_required
def reveal_answer():
    data = request.json or {}
    idx = int(data.get("index", -1))
    q = (
        game_state.questions[game_state.current_question_index]
        if game_state.questions
        else None
    )
    if q is None or not (0 <= idx < len(q["answers"])):
        return jsonify({"ok": False, "error": "Invalid answer index"}), 400

    if idx not in game_state.revealed_answers:
        game_state.revealed_answers.add(idx)
        pts = q["answers"][idx]["points"]
        game_state.round_points += pts

    save_game_state()
    broadcast_state({"sound": "face_off_reveal"})
    return jsonify({"ok": True, "state": game_state.to_admin_dict()})


@app.post("/api/admin/strike")
@admin_required
def add_strike():
    game_state.strikes = min(game_state.strikes + 1, 3)
    print("Adding strike")
    save_game_state()
    broadcast_state({"sound": "face_off_strike"})
    return jsonify({"ok": True, "state": game_state.to_admin_dict()})


@app.post("/api/admin/clear_strikes")
@admin_required
def clear_strikes():
    game_state.strikes = 0
    save_game_state()
    broadcast_state()
    return jsonify({"ok": True, "state": game_state.to_admin_dict()})


@app.post("/api/admin/award_round")
@admin_required
def award_round():
    data = request.json or {}
    team_index = int(data.get("team_index", 0))
    if not (0 <= team_index < len(game_state.teams)):
        return jsonify({"ok": False, "error": "Invalid team index"}), 400

    game_state.teams[team_index]["score"] += game_state.round_points
    game_state.round_points = 0
    save_game_state()
    broadcast_state({"sound": "face_off_correct_ans"})
    return jsonify({"ok": True, "state": game_state.to_admin_dict()})


@app.post("/api/admin/set_score")
@admin_required
def set_score():
    data = request.json or {}
    team_index = int(data.get("team_index", 0))
    score = int(data.get("score", 0))
    if not (0 <= team_index < len(game_state.teams)):
        return jsonify({"ok": False, "error": "Invalid team index"}), 400
    game_state.teams[team_index]["score"] = score
    save_game_state()
    broadcast_state()
    return jsonify({"ok": True, "state": game_state.to_admin_dict()})


@app.post("/api/admin/sound")
@admin_required
def trigger_sound():
    data = request.json or {}
    kind = data.get("kind", "good")
    # Accept any sound key and let the client decide what to play;
    # this powers the admin soundboard.
    broadcast_state({"sound": kind})
    return jsonify({"ok": True})


@app.post("/api/admin/enable_buzzing")
@admin_required
def enable_buzzing():
    game_state.buzzing_enabled = True
    save_game_state()
    broadcast_state()
    return jsonify({"ok": True, "state": game_state.to_admin_dict()})

@app.post("/api/admin/disable_buzzing")
@admin_required
def disable_buzzing():
    game_state.buzzing_enabled = False
    save_game_state()
    broadcast_state()
    return jsonify({"ok": True, "state": game_state.to_admin_dict()})

@socketio.on("connect")
def handle_connect():
    emit("state_update", {"state": game_state.to_public_dict()})

@socketio.on("buzz_in")
def handle_buzz_in():
    if game_state.buzzing_enabled:
        # Notify all admins that someone buzzed in
        socketio.emit("buzz_notification", {})
        # Disable buzzing after someone buzzes in
        game_state.buzzing_enabled = False
        save_game_state()
        broadcast_state()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    socketio.run(app, host="0.0.0.0", port=port)

