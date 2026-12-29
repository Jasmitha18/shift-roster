# Shift Roster
Needs Node.js 20.6+ and MongoDB running locally.

## Run
    npm install
    copy .env.example .env      (Mac/Linux: cp), then set JWT_SECRET and SETUP_KEY
    npm run build
    npm start                   http://localhost:4000
    npm test

A random secret: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

## First run
The first screen creates the single admin account using SETUP_KEY. Then open Employee Holiday Management and create each login.

## MongoDB
Database `roster`, created automatically. `states` holds employees, holiday requests, approvals, rosters and public holidays; `users` holds logins (bcrypt hashes).
Back up before upgrading: mongodump --db roster
The upgrade sets every shift to 1 person once. Change it in Settings.

## Employees on other devices
Only this computer can connect by default. HOST=0.0.0.0 allows your Wi-Fi network, but plain HTTP sends passwords unencrypted. Use HTTPS (and SECURE_COOKIE=true) before wider use.
