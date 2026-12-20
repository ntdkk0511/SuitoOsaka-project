import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

export const SURVEY_RESPONSES_KEY = 'tekuteku_survey_responses';
export const SURVEY_DONE_KEY = 'tekuteku_zoheikyoku_survey_done';
export const SURVEY_SESSION_KEY = 'tekuteku_zoheikyoku_survey_shown_session';

export function saveSurveyLocally(response) {
  try {
    const existing = JSON.parse(localStorage.getItem(SURVEY_RESPONSES_KEY) || '[]');
    localStorage.setItem(SURVEY_RESPONSES_KEY, JSON.stringify([...existing, response]));
    return true;
  } catch (error) {
    console.warn('Survey local save failed', error);
    return false;
  }
}

export async function submitSurvey(response) {
  saveSurveyLocally(response);
  try {
    await addDoc(collection(db, 'surveyResponses'), { ...response, submittedAt: serverTimestamp() });
    return true;
  } catch (error) {
    console.warn('Survey Firestore save failed; response is retained locally', error);
    return false;
  }
}

export function exportSurveyCsv() {
  let rows = [];
  try { rows = JSON.parse(localStorage.getItem(SURVEY_RESPONSES_KEY) || '[]'); } catch { /* empty export */ }
  const columns = ['surveyId', 'submittedAt', 'language', 'q1_age', 'q1_residence', 'q2', 'q3', 'q4', 'q5', 'q6'];
  const escape = value => `"${String(Array.isArray(value) ? value.join('|') : value ?? '').replaceAll('"', '""')}"`;
  return [columns.join(','), ...rows.map(row => columns.map(column => escape(column.startsWith('q') ? row.answers?.[column] : row[column])).join(','))].join('\r\n');
}
