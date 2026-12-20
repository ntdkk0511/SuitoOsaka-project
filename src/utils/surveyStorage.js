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
  const savedLocally = saveSurveyLocally(response);
  try {
    const result = await fetch('/api/survey-log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(response),
    });
    if (!result.ok) throw new Error(`HTTP ${result.status}`);
  } catch (error) {
    console.warn('Survey local text log unavailable; continuing submission', error);
  }
  try {
    await addDoc(collection(db, 'surveyResponses'), { ...response, submittedAt: serverTimestamp() });
    console.info('[survey] saved to:', savedLocally ? 'firestore, localStorage' : 'firestore (localStorage save failed)');
    return true;
  } catch (error) {
    console.warn('Survey Firestore save failed; response is retained locally', error);
    console.info('[survey] saved to:', savedLocally ? 'localStorage only' : 'nowhere (localStorage save failed)');
    return false;
  }
}
