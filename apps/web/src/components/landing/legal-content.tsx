import React from 'react';
import { SCHOOL_ADDRESS, SCHOOL_EMAIL, SCHOOL_EMAIL_MAILTO, SCHOOL_NAME } from '@/lib/school-contact';

/**
 * The website's Terms and Privacy Policy. The footer popups and the /terms and /privacy pages show this same
 * text. The Privacy Policy describes what the system does today: change it together with the system.
 */
export type LegalDocumentId = 'terms' | 'privacy';

interface LegalSection {
  heading: string;
  paragraphs?: string[];
  points?: string[];
  contact?: boolean;
}

interface LegalDocument {
  title: string;
  updated: string;
  intro: string;
  sections: LegalSection[];
}

export const LEGAL_DOCUMENTS: Record<LegalDocumentId, LegalDocument> = {
  terms: {
    title: 'Terms and Conditions',
    updated: '23 December 2026',
    intro: `These terms explain how to use the ${SCHOOL_NAME} website and its online school services for students, guardians, applicants and staff. By using them you agree to these terms. If you do not agree, please do not use the online services; you can always contact the school office instead.`,
    sections: [
      {
        heading: '1. Using the website',
        paragraphs: [
          'The public pages give general information about the school, admissions, vacancies and news. Anyone may read them for personal, educational and other lawful purposes.',
          'The signed-in areas are only for people to whom the school has given an account. What you can see and do there depends on your role.',
        ],
      },
      {
        heading: '2. Your responsibilities',
        points: [
          'Give true and complete information in applications, forms and messages.',
          'Keep your password private and do not let anyone else use your account.',
          'Sign out when you use a shared computer or phone.',
          'Tell the school promptly if you think someone else has used your account, or if your contact details change.',
        ],
      },
      {
        heading: '3. Student and guardian accounts',
        paragraphs: [
          'Accounts are personal. A student account is for that student. A guardian account shows information only about students the school has linked to that guardian, and only the kinds of information the school has allowed.',
          'The school may ask for documents before it links a guardian to a student. It may suspend or close an account that is misused, was opened with false information, or is no longer needed because a student, guardian or member of staff has left.',
        ],
      },
      {
        heading: '4. Accuracy of information',
        paragraphs: [
          'We try to keep the website correct and up to date, but dates, fees, requirements and other details can change. If something matters for a decision, please check it with the school office first.',
          'If you find a mistake on the website or in your own record, please tell us so that we can check and correct it.',
        ],
      },
      {
        heading: '5. Academic information',
        paragraphs: [
          'Marks, attendance, timetables and results shown online are there to keep students and guardians informed. Results can change until the school publishes them, and the school may correct a published result if it finds an error.',
          'When an official document is needed, such as a transcript or certificate, use the one issued by the Registrar. A screenshot of a page is not an official document.',
          'Submitting an online application does not guarantee admission. The school tells applicants its decision after review.',
        ],
      },
      {
        heading: '6. Fees and online payments',
        paragraphs: [
          'Online payments are made on the checkout page of Chapa, a separate payment company, whose own terms also apply there. A payment counts as received when the school system has confirmed it with Chapa or the finance office has recorded it. Questions about fees, corrections and refunds go to the finance office.',
        ],
      },
      {
        heading: '7. Acceptable use',
        paragraphs: ['When you use the website or the online services, you must not:'],
        points: [
          'try to open accounts, records or parts of the system that are not meant for you;',
          'change, copy in bulk or share other people’s personal information;',
          'upload harmful files, or try to disturb, overload or get around the security of the system;',
          'send abusive, threatening, misleading or unlawful messages;',
          'pretend to be another person or to speak for the school.',
        ],
      },
      {
        heading: '8. The Keleme assistant',
        paragraphs: [
          'Keleme answers questions automatically and can make mistakes. Please check important answers with the school office. Do not type passwords or other people’s private information into the chat.',
        ],
      },
      {
        heading: '9. Intellectual property',
        paragraphs: [
          'The school name, crest, text, photographs and learning materials on this website belong to the school or to the people who allowed the school to use them. You may view and print pages for personal or classroom use. Please ask the school before you publish or sell any of this material, or use photographs of students.',
        ],
      },
      {
        heading: '10. Service availability',
        paragraphs: [
          'We work to keep the website and online services available, but cannot promise that they will never be interrupted. They may be unavailable during maintenance, or because of internet, power or supplier problems. If an online service is down close to a deadline, please contact the school office.',
          'The website links to other sites, such as maps, social media and the payment page. The school does not control those sites and is not responsible for their content.',
        ],
      },
      {
        heading: '11. Changes to these terms',
        paragraphs: [
          'The school may update these terms when its services change. The date at the top shows the latest version.',
        ],
      },
      { heading: '12. Contact', paragraphs: ['For questions about these terms, please contact the school:'], contact: true },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    updated: '23 December 2026',
    intro: `This policy explains what personal information ${SCHOOL_NAME} collects through its website and school management system, what it is used for, and who can see it.`,
    sections: [
      {
        heading: '1. Information we collect',
        points: [
          'Information you type into forms on this website: admission applications, job applications, contact messages and newsletter sign-ups.',
          'Records the school creates while a student is enrolled or a person works at the school.',
          'Technical information: for sign-in and security records, your IP address and the type of browser you use.',
        ],
      },
      {
        heading: '2. Student and guardian information',
        paragraphs: [
          'For students and applicants we keep details such as name, gender, date of birth, contact details, previous school, and the documents provided for admission. For guardians we keep name, contact details, relationship to the student and, where the school asks for it, an identity document.',
          'Much of this information is about children. We ask that a parent or guardian takes part in the application, and that only information needed for the application is provided.',
        ],
      },
      {
        heading: '3. Account information',
        paragraphs: [
          'For each account we keep the username, contact details, role, account status and sign-in sessions. Passwords are stored only in a protected (hashed) form, so staff cannot read them.',
          'The website uses cookies that are needed to keep you signed in and to protect forms. It also keeps small amounts of information in your browser, such as your name and role after sign-in, display choices and an application you have submitted from that browser.',
        ],
      },
      {
        heading: '4. Academic records',
        paragraphs: [
          'We keep enrolment, grade and section, subjects, attendance, marks, results, promotion decisions, conduct records, and requests for documents such as transcripts.',
        ],
      },
      {
        heading: '5. Financial and payment information',
        paragraphs: [
          'We keep fees, invoices, discounts, payments, receipts and refunds. Online payments are made on the checkout page of Chapa. To start a payment we send Chapa the amount, a payment reference and the payer’s name and contact details. You enter your payment details on Chapa’s page, not on ours. Chapa tells us whether the payment succeeded.',
        ],
      },
      {
        heading: '6. How we use information',
        points: [
          'to handle admissions, enrolment, teaching, assessment and certificates;',
          'to manage fees and payments;',
          'to keep students and guardians informed;',
          'to handle job applications and staff administration;',
          'to answer questions sent to the school;',
          'to keep the system secure and find and correct errors.',
        ],
      },
      {
        heading: '7. Who can see it',
        paragraphs: [
          'Access depends on a person’s role. Teachers, the Registrar, finance staff and school leaders see what their work requires. Students see their own records. Guardians see information only about students linked to them, and only the kinds of information the school has allowed.',
        ],
      },
      {
        heading: '8. How we protect it',
        points: [
          'signing in is required for all school records, and repeated failed sign-ins are blocked for a time;',
          'uploaded documents are kept in private storage, not on public pages;',
          'important actions in the system are recorded in a log.',
        ],
        paragraphs: [
          'No system is completely secure, but we take these steps. If you think your information or account has been misused, please contact us at once.',
        ],
      },
      {
        heading: '9. Sharing with others',
        paragraphs: [
          'We do not sell personal information. Some outside companies process information so that our services can work:',
        ],
        points: [
          'Hosting: the database of the school system is held by an outside cloud database company.',
          'Payments: Chapa, as described above.',
          'Email: messages are sent through an outside email service.',
          'Keleme assistant: when it is switched on, your question is sent to an outside artificial intelligence provider to produce the answer. If you are signed in, this can include school information that you are allowed to see and that is needed for the answer.',
          'Page content: some pages load a map from OpenStreetMap and fonts from Google. Those services receive your IP address when the page loads.',
        ],
      },
      {
        heading: '10. When the law or safety requires it',
        paragraphs: [
          'The school may also share information with education authorities, another school a student moves to, or other authorities when this is required, or when it is needed to protect a student.',
        ],
      },
      {
        heading: '11. Email and the newsletter',
        paragraphs: [
          'We send emails about accounts, applications, results, fees and other school matters. Signed-in users can switch some of these off in their notification settings; messages about security and accounts are always sent.',
          'The newsletter is sent only to people who asked for it and confirmed their address. We keep the address, the date you agreed, and whether you are subscribed. The emails include an unsubscribe link that works without signing in. After you unsubscribe we keep the address marked as unsubscribed; you can ask us to delete it.',
        ],
      },
      {
        heading: '12. How long we keep information',
        paragraphs: [
          'Student, academic and financial records are kept as part of the school’s permanent records, including after a student leaves, so that the school can issue transcripts and answer later questions. Keleme conversations of signed-in users are deleted after a set period, normally 90 days. For other information, we have not set one fixed period; you can ask us about yours.',
        ],
      },
      {
        heading: '13. Your choices',
        paragraphs: [
          'You can ask the school what information it holds about you or your child, ask for mistakes to be corrected, and ask for information that is no longer needed to be deleted. The school will check who is asking first, and will explain if a record has to be kept.',
        ],
      },
      {
        heading: '14. Changes to this policy',
        paragraphs: ['We will update this policy when our services change. The date at the top shows the latest version.'],
      },
      { heading: '15. Contact', paragraphs: ['For questions or requests about your information, please contact the school:'], contact: true },
    ],
  },
};

export const LegalText: React.FC<{ id: LegalDocumentId; headingLevel?: 'h2' | 'h3' }> = ({ id, headingLevel: Heading = 'h3' }) => {
  const doc = LEGAL_DOCUMENTS[id];
  return (
    <div className="space-y-7 text-[15px] leading-relaxed text-slate-700">
      <div className="space-y-3">
        <p className="text-sm text-slate-500">Last updated: {doc.updated}</p>
        <p>{doc.intro}</p>
      </div>
      {doc.sections.map((section) => (
        <section key={section.heading} className="space-y-2.5">
          <Heading className="font-serif text-lg font-bold text-[#0B1843]">{section.heading}</Heading>
          {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          {section.points && (
            <ul className="list-disc space-y-1.5 pl-5 marker:text-[#B07D4F]">
              {section.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          )}
          {section.contact && (
            <address className="not-italic">
              {SCHOOL_NAME}
              <br />
              {SCHOOL_ADDRESS}
              <br />
              <a href={SCHOOL_EMAIL_MAILTO} className="break-all font-semibold text-[#0B1843] underline underline-offset-2">
                {SCHOOL_EMAIL}
              </a>
            </address>
          )}
        </section>
      ))}
    </div>
  );
};

/** The same text as a page of its own, for direct links and for visitors without JavaScript. */
export const LegalPage: React.FC<{ id: LegalDocumentId }> = ({ id }) => (
  <div className="bg-[#FAF9F6]">
    <div className="border-b-4 border-[#540518] bg-[#0B1843] px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="mx-auto max-w-3xl font-serif text-3xl font-bold tracking-tight text-white sm:text-4xl">
        {LEGAL_DOCUMENTS[id].title}
      </h1>
    </div>
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:py-16">
      <LegalText id={id} headingLevel="h2" />
    </div>
  </div>
);
