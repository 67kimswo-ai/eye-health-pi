@echo off
chcp 65001 >nul
echo.
echo ========================================
echo  Eye-Health - GitHub backup script
echo  Repository: 67kimswo-ai/eye-health-pi
echo ========================================
echo.

:: Show current folder
echo [Step 1] Current folder: %CD%
echo.

:: Initialize Git
echo [Step 2] Initializing Git...
git init
git branch -M main
echo.

:: Connect remote repository
echo [Step 3] Connecting GitHub repository...
git remote remove origin 2>nul
git remote add origin https://github.com/67kimswo-ai/eye-health-pi.git
echo Connected: https://github.com/67kimswo-ai/eye-health-pi.git
echo.

:: Add files
echo [Step 4] Adding files...
git add .
echo.

:: Commit
echo [Step 5] Committing...
git commit -m "Eye-Health backup - Pi SDK + vision test + Vercel deploy"
echo.

:: Push
echo [Step 6] Uploading to GitHub...
echo (Log in if a GitHub login window appears)
echo.
git push -u origin main
echo.

echo ========================================
echo  Backup complete!
echo  Check: https://github.com/67kimswo-ai/eye-health-pi
echo ========================================
pause
