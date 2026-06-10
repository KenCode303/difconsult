/**
 * DIF Consult — Consultation Form Backend (Google Apps Script)
 *
 * Setup Instructions:
 * 1. Go to https://script.google.com
 * 2. Create a new project named "DIF Consult Consultation Backend"
 * 3. Paste this code
 * 4. Set up Script Properties (Project Settings > Script properties):
 *    - CONSULTATION_SHEET_ID: Your Google Sheet ID for storing submissions
 * 5. Deploy as Web App (Deploy > New deployment > Web app)
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Copy the Web App URL and replace CONSULTATION_GOOGLE_SCRIPT_URL in js/main.js
 *
 * See CONSULTATION-FORM-SETUP.md for the full walkthrough.
 */

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);

    // Validate required fields
    if (!data.firstName || !data.lastName || !data.email || !data.subject || !data.message) {
      return ContentService
        .createTextOutput(JSON.stringify({
          success: false,
          message: 'Missing required fields'
        }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    const sheetId = PropertiesService.getScriptProperties().getProperty('CONSULTATION_SHEET_ID');
    if (!sheetId) {
      throw new Error('CONSULTATION_SHEET_ID not configured in script properties');
    }

    const sheet = SpreadsheetApp.openById(sheetId).getSheets()[0];

    // Add headers if this is the first row
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(['Timestamp', 'First Name', 'Last Name', 'Email', 'Subject', 'Message', 'Type']);
    }

    sheet.appendRow([
      new Date(),
      data.firstName,
      data.lastName,
      data.email,
      data.subject,
      data.message,
      data.type || 'consultation'
    ]);

    return ContentService
      .createTextOutput(JSON.stringify({
        success: true,
        message: 'Consultation request submitted successfully'
      }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    Logger.log('Error processing consultation form: ' + error.toString());

    return ContentService
      .createTextOutput(JSON.stringify({
        success: false,
        message: 'Error processing form submission: ' + error.toString()
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// Handle GET requests (for testing the deployment)
function doGet() {
  return ContentService
    .createTextOutput(JSON.stringify({
      success: true,
      message: 'DIF Consult consultation backend is running',
      timestamp: new Date().toISOString()
    }))
    .setMimeType(ContentService.MimeType.JSON);
}
