// The privacy notices of Tropos: which there are, their version, and the text for people who work with Tropos Energy and Tropos Field (C.11B, B65).
//
// DRAFT. No text here is approved by REAP or counsel. It says what the software does, sentence by sentence as in docs/108 §6, and names what is
// not decided. An approved text is a new version without "-draft" and with status `approved`: a decision of REAP (OA-15), made in a pull
// request. A new version has to be read again; an acknowledgement of an earlier one never counts for it.
export type NoticeKey = 'driver' | 'work';
export interface NoticeSection { heading: string; text: string; /** What REAP or counsel still has to say here. */ open?: string }
export interface PrivacyNotice { key: NoticeKey; version: string; status: 'draft' | 'approved'; title: string }

export const NOTICES: Record<NoticeKey, PrivacyNotice> = {
  /** Tropos Driver shows its own text (apps/driver, Privacy). */
  driver: { key: 'driver', version: 'tropos-privacy-2026-11-draft', status: 'draft', title: 'Privacy in Tropos Driver' },
  work: { key: 'work', version: 'tropos-work-privacy-2026-12-draft', status: 'draft', title: 'Privacy for people who work with Tropos Energy and Tropos Field' },
};

export const WORK_NOTICE: readonly NoticeSection[] = [
  { heading: 'Who is responsible', text: 'Tropos is developed by REAP (Renewable Energy Asset Performance Ltd.), Grenada.', open: 'Who is responsible for your data in each case (REAP, or the company you work for), and whom you can ask.' },
  { heading: 'What Tropos holds about you', text: 'Your name, e-mail address and, if you gave it, telephone number; your roles; when you signed in and from which kind of browser; what you did in Tropos: for example who approved a report or closed a work order.' },
  { heading: 'If you work on site', text: 'Your visits, the times you record, your notes, measurements and photographs. Tropos Field does not follow where you are. A photograph can show people and places: take what the work needs, and no more.' },
  { heading: 'What it is used for', text: 'To let you do your work, to show who did what, and to keep the platform safe. Tropos makes no ranking of people and decides nothing about a person by itself.', open: 'The legal ground for each use.' },
  { heading: 'Who can see it', text: 'People of your organisation with the right to it. A customer sees the record of a visit and which company carried it out. Working times are seen by you and by those who approve them, never by the customer. Support by Tropos staff needs a second person, ends after at most eight hours and is recorded.', open: 'Which companies process data for REAP, and in which country. None has been chosen.' },
  { heading: 'How long it is kept', text: 'Tropos deletes little by itself: technical records such as old sign-ins after the periods that are shown below.', open: 'How long reports, evidence and the record of work are kept.' },
  { heading: 'What you can do', text: 'You can download a copy of what Tropos holds about you at any time. You can ask for a correction or for your data to be erased; a person looks at every request. Records of finished work, of money and of security may have to stay, where possible without your name.', open: 'Who decides about a request, and how long that takes.' },
  { heading: 'Complaints', text: 'Speak with the person responsible in your organisation first.', open: 'To which authority a complaint can be made.' },
];
