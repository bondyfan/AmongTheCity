import { toast } from '../../toasts.js';
import { missionFailed } from '../../mission-failed.js';
import { MOBILE } from '../../mobile.js';
import { trip } from './trip.js';
import { incoming } from './call.js';
import { passenger } from './passenger.js';
import { display } from './display.js';
import { speak, warmSpeech, isSpeaking, stopSpeech } from './speech.js';
import './style.css';

function notify(text,sub,failed = false) {
  if (failed) return missionFailed(1,text,sub);
  toast(text,{sub,kind:sub?'good':undefined,ms:sub?8200:4100});
}

export function mount(ctx) {
  return trip(ctx,{ incoming, passenger, display, notify, mobile:MOBILE,
    speak, warmSpeech, isSpeaking, stopSpeech });
}
