import type { EventKind, EventStatus } from './client';

export type EventsLocale = 'ro' | 'en';

/** Texts of the events pages, in Romanian and English (kept in the events feature). */
export interface EventsText {
  title: string;
  lead: string;
  disclaimer: string;
  noCompetitions: string;
  kinds: Record<EventKind, string>;
  statuses: Record<EventStatus, string>;
  filterKind: string;
  allKinds: string;
  loading: string;
  loadError: string;
  retry: string;
  empty: string;
  mapLabel: string;
  listLabel: string;
  organizer: string;
  place: string;
  date: string;
  unknown: string;
  official: string;
  officialHint: string;
  propose: string;
  proposeTitle: string;
  proposeIntro: string;
  loginNeeded: string;
  login: string;
  form: {
    title: string;
    kind: string;
    startsOn: string;
    endsOn: string;
    place: string;
    organizer: string;
    organizerHint: string;
    url: string;
    urlHint: string;
    description: string;
    location: string;
    locationHint: string;
    locationNone: string;
    locationChosen: (position: string) => string;
    submit: string;
    sending: string;
    required: string;
    badUrl: string;
    badDates: string;
    errors: Record<string, string>;
    sentTitle: string;
    sentBody: string;
    another: string;
  };
  admin: {
    title: string;
    intro: string;
    status: string;
    note: string;
    noteHint: string;
    save: string;
    saving: string;
    saved: string;
    saveError: string;
    approve: string;
    reject: string;
    count: (n: number) => string;
    proposed: string;
    emptyQueue: string;
    forbidden: string;
  };
}

export const EVENTS_TEXT: Record<EventsLocale, EventsText> = {
  ro: {
    title: 'Evenimente montane',
    lead: 'Marșuri, tururi ghidate, întâlniri și acțiuni de curățare a traseelor, în munții din România.',
    disclaimer:
      'Datele sunt trimise de organizatori și verificate doar ca formă de către echipa Muntaro. Data, locul și condițiile pot fi schimbate: nu sunt garantate. Verifică întotdeauna la sursa oficială, prin linkul evenimentului. Niciun traseu nu e declarat sigur.',
    noCompetitions:
      'Nu publicăm curse, concursuri sau competiții. Evenimentele propuse apar abia după verificarea unui administrator.',
    kinds: {
      march: 'Marș',
      tour: 'Tur ghidat',
      meetup: 'Întâlnire',
      cleanup: 'Curățenie pe trasee',
      other: 'Altele',
    },
    statuses: { pending: 'În așteptare', approved: 'Aprobat', rejected: 'Respins' },
    filterKind: 'Tip eveniment',
    allKinds: 'Toate tipurile',
    loading: 'Se încarcă evenimentele…',
    loadError: 'Nu am putut încărca evenimentele. Încearcă din nou.',
    retry: 'Reîncearcă',
    empty: 'Nu sunt evenimente aprobate în perioada următoare.',
    mapLabel: 'Harta evenimentelor',
    listLabel: 'Lista evenimentelor',
    organizer: 'Organizator',
    place: 'Loc',
    date: 'Data',
    unknown: 'necunoscut',
    official: 'Pagina oficială a evenimentului',
    officialHint: 'se deschide într-o pagină nouă',
    propose: 'Propune un eveniment',
    proposeTitle: 'Propune un eveniment',
    proposeIntro:
      'Evenimentul apare în listă și pe hartă abia după ce un administrator îl verifică. Nu cerem și nu afișăm datele tale de contact; apare doar numele organizatorului pe care îl scrii mai jos.',
    loginNeeded: 'Ca să propui un eveniment, intră în cont (cu adresa de e-mail verificată).',
    login: 'Intră în cont',
    form: {
      title: 'Titlul evenimentului',
      kind: 'Tipul evenimentului',
      startsOn: 'Data de început',
      endsOn: 'Data de sfârșit (dacă durează mai multe zile)',
      place: 'Locul (numele)',
      organizer: 'Organizatorul (nume public)',
      organizerHint: 'Numele asociației, clubului sau al persoanei care organizează. Se afișează public.',
      url: 'Link oficial al evenimentului',
      urlHint: 'Pagina organizatorului sau anunțul oficial (începe cu https://).',
      description: 'Descriere scurtă (opțional)',
      location: 'Locul pe hartă',
      locationHint: 'Apasă pe hartă unde se adună participanții.',
      locationNone: 'Nu ai ales încă locul.',
      locationChosen: (position) => `Loc ales: ${position}`,
      submit: 'Trimite spre verificare',
      sending: 'Se trimite…',
      required: 'Completează acest câmp.',
      badUrl: 'Scrie un link care începe cu http:// sau https://.',
      badDates: 'Data de sfârșit nu poate fi înaintea celei de început.',
      errors: {
        unauthorized: 'Intră în cont ca să propui un eveniment.',
        email_not_verified: 'Verifică mai întâi adresa de e-mail.',
        rate_limited: 'Ai trimis prea multe evenimente azi. Încearcă mâine.',
        competition_not_allowed: 'Nu publicăm curse, concursuri sau competiții.',
        outside_coverage: 'Locul ales e în afara zonei acoperite.',
        validation_error: 'Verifică datele: data nu poate fi în trecut, iar linkul trebuie să fie valid.',
        network_error: 'Nu s-a putut ajunge la server. Verifică conexiunea.',
        generic: 'Nu am putut trimite evenimentul. Încearcă din nou.',
      },
      sentTitle: 'Evenimentul a fost trimis',
      sentBody:
        'Un administrator îl verifică. Apare în listă și pe hartă abia după aprobare; nu îți trimitem e-mailuri despre el.',
      another: 'Propune alt eveniment',
    },
    admin: {
      title: 'Evenimente propuse',
      intro:
        'Verifică fiecare eveniment înainte să apară public: linkul oficial, data și locul. Respinge curse, concursuri și orice încurajează riscul.',
      status: 'Stare',
      note: 'Notă internă (nu se afișează public)',
      noteHint: 'Cel mult 500 de caractere.',
      save: 'Salvează',
      saving: 'Se salvează…',
      saved: 'Salvat.',
      saveError: 'Nu am putut salva. Încearcă din nou.',
      approve: 'Aprobă',
      reject: 'Respinge',
      count: (n) => (n === 1 ? '1 eveniment' : `${n} evenimente`),
      proposed: 'Propus la',
      emptyQueue: 'Niciun eveniment în această stare.',
      forbidden: 'Doar editorii și administratorii verifică evenimentele.',
    },
  },
  en: {
    title: 'Mountain events',
    lead: 'Marches, guided tours, meetups and trail clean-ups in the mountains of Romania.',
    disclaimer:
      'Details are sent by organizers and checked by the Muntaro team only for form. Dates, places and conditions can change: they are not guaranteed. Always check the official source through the event link. No trail is declared safe.',
    noCompetitions:
      'We do not publish races, contests or competitions. Proposed events appear only after an administrator verifies them.',
    kinds: {
      march: 'March',
      tour: 'Guided tour',
      meetup: 'Meetup',
      cleanup: 'Trail clean-up',
      other: 'Other',
    },
    statuses: { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' },
    filterKind: 'Event type',
    allKinds: 'All types',
    loading: 'Loading events…',
    loadError: 'We could not load the events. Try again.',
    retry: 'Try again',
    empty: 'There are no approved events coming up.',
    mapLabel: 'Events map',
    listLabel: 'Events list',
    organizer: 'Organizer',
    place: 'Place',
    date: 'Date',
    unknown: 'unknown',
    official: 'Official event page',
    officialHint: 'opens in a new page',
    propose: 'Propose an event',
    proposeTitle: 'Propose an event',
    proposeIntro:
      'The event appears in the list and on the map only after an administrator verifies it. We do not ask for or show your contact details; only the organizer name you write below is shown.',
    loginNeeded: 'To propose an event, sign in (with a verified e-mail address).',
    login: 'Sign in',
    form: {
      title: 'Event title',
      kind: 'Event type',
      startsOn: 'Start date',
      endsOn: 'End date (if it lasts several days)',
      place: 'Place (name)',
      organizer: 'Organizer (public name)',
      organizerHint: 'The name of the association, club or person organizing. It is shown publicly.',
      url: 'Official event link',
      urlHint: 'The organizer page or official announcement (starts with https://).',
      description: 'Short description (optional)',
      location: 'Place on the map',
      locationHint: 'Tap the map where participants meet.',
      locationNone: 'No place chosen yet.',
      locationChosen: (position) => `Chosen place: ${position}`,
      submit: 'Send for verification',
      sending: 'Sending…',
      required: 'Fill in this field.',
      badUrl: 'Enter a link that starts with http:// or https://.',
      badDates: 'The end date cannot be before the start date.',
      errors: {
        unauthorized: 'Sign in to propose an event.',
        email_not_verified: 'Verify your e-mail address first.',
        rate_limited: 'You sent too many events today. Try again tomorrow.',
        competition_not_allowed: 'We do not publish races, contests or competitions.',
        outside_coverage: 'The chosen place is outside the covered area.',
        validation_error: 'Check the details: the date cannot be in the past and the link must be valid.',
        network_error: 'The server could not be reached. Check your connection.',
        generic: 'We could not send the event. Try again.',
      },
      sentTitle: 'The event was sent',
      sentBody:
        'An administrator verifies it. It appears in the list and on the map only after approval; we send no e-mails about it.',
      another: 'Propose another event',
    },
    admin: {
      title: 'Proposed events',
      intro:
        'Check every event before it goes public: the official link, the date and the place. Reject races, contests and anything that encourages risk.',
      status: 'Status',
      note: 'Internal note (not shown publicly)',
      noteHint: 'At most 500 characters.',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved.',
      saveError: 'We could not save. Try again.',
      approve: 'Approve',
      reject: 'Reject',
      count: (n) => (n === 1 ? '1 event' : `${n} events`),
      proposed: 'Proposed on',
      emptyQueue: 'No events in this status.',
      forbidden: 'Only editors and administrators verify events.',
    },
  },
};
