# Consultation Form Backend Setup

The "Get a Consultation" form collects these fields and stores submissions in a
Google Sheet via a Google Apps Script web app (no server required):

- First Name (required)
- Last Name (required)
- Email (required)
- Subject (required)
- Message (required)

## Setup Instructions

### 1. Create a Google Sheet

1. Go to [Google Sheets](https://sheets.google.com)
2. Create a new spreadsheet (e.g. "DIF Consult — Consultation Requests")
3. Copy the Sheet ID from the URL (the long string between `/d/` and `/edit`)

### 2. Create the Google Apps Script

1. Go to [Google Apps Script](https://script.google.com)
2. Click **New Project** and name it "DIF Consult Consultation Backend"
3. Delete the default code and paste the contents of `consultation-backend.gs.js`
4. Click Save

### 3. Configure Script Properties

1. In the Apps Script editor, go to **Project Settings > Script properties**
2. Add a new property:
   - **Property**: `CONSULTATION_SHEET_ID`
   - **Value**: the Sheet ID from step 1
3. Click Save

### 4. Deploy as Web App

1. Click **Deploy > New deployment**
2. Select type **Web app**
3. Configure:
   - **Execute as**: Me
   - **Who has access**: Anyone
4. Click **Deploy** and copy the Web App URL

### 5. Update the Website

1. Open `js/main.js`
2. Find: `const CONSULTATION_GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec';`
3. Replace the placeholder URL with your Web App URL
4. Deploy the website

## Testing

Visit the Web App URL directly in a browser — it should return a JSON response
confirming the backend is running. Then submit the form on the site and check
that a row appears in the Google Sheet.

## Data Structure

Submissions are stored with these columns:

| Timestamp | First Name | Last Name | Email | Subject | Message | Type |
|-----------|-----------|-----------|-------|---------|---------|------|

## Troubleshooting

- **CORS errors**: ensure the Web App is deployed with "Who has access: Anyone"
  and the form posts with `Content-Type: text/plain` (already configured).
- **No rows appearing**: verify `CONSULTATION_SHEET_ID` is correct and check the
  Apps Script execution logs.
- **Form not submitting**: check the browser console and confirm the Web App URL
  in `js/main.js` is correct.
