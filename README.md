# Family Feud Vibe

A small Flask + Socket.IO app for running a Family Feud-style game with a player view and an admin control room.

## What This App Does

- `/player` is the audience/player display.
- `/admin` is the host/admin control room.
- `/` redirects to `/player`.
- The default admin login is:
  - Username: `admin`
  - Password: `password`

The app now saves the current game setup to `game_state.json`, so saved questions and scores can survive page refreshes and app restarts.

## Setup

From the project folder:

```zsh
cd /Users/albyyy/Documents/Coding/python_projects/family_feud_vibe
```

Create a virtual environment:

```zsh
python3 -m venv .venv
```

Activate it:

```zsh
source .venv/bin/activate
```

Install the requirements:

```zsh
pip install -r requirements.txt
```

## Run The App

Start the server:

```zsh
python app.py
```

By default, it runs on port `5000`.

If port `5000` is already in use, run it on another port:

```zsh
PORT=5001 python app.py
```

## How To Use It

Open the app in a browser on the machine running the server:

- Players should go to `http://localhost:5000/player`
- Admins should go to `http://localhost:5000/admin`

If you started the app with another port such as `5001`, replace `5000` with that port in the URLs.

## Admin Login

When an admin opens `/admin`, they will be asked to log in.

Use:

- Username: `admin`
- Password: `password`

The password is `password` with no quotes.

## Game Flow

1. An admin logs into `/admin`.
2. The admin enters team names and scores.
3. The admin adds questions and answers.
4. The admin clicks `Save Setup` or `Push Questions to Game`.
5. Players on `/player` will see the live board update automatically.
6. The admin can reveal answers, add strikes, enable buzzing, and award points from the admin panel.

## Existing Virtual Environment In This Repo

This repo already contains a virtual environment folder named `family_feud/`.

If you want to use that one instead of creating a new `.venv`, activate it with:

```zsh
source family_feud/bin/activate
```

## Stop The App

Press `Control + C` in the terminal where the server is running.

To leave the virtual environment:

```zsh
deactivate
```
