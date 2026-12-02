/* MEDORA – kurumsal ve yasal sayfalar.
   [KÖŞELİ PARANTEZ] içindeki alanlar gerçek bilgilerle doldurulmalı.
   Yasal metinler şablondur: yayından önce bir avukata kontrol ettirin. */
'use strict';

const COMPANY = '[MEDORA Sağlık Turizmi Ltd. Şti.]';
const ADDRESS = '[Address, District, İstanbul, Türkiye]';
const EMAIL = '[info@example.com]';
const KVKK_EMAIL = '[kvkk@example.com]';
const PHONE = '+90 000 000 00 00';
const UPDATED = '1 December 2026';

module.exports.pages = function ({ page, pageHero, faqHtml, faqSchema, ic, arrow }) {
  const out = [];
  const add = (o) => out.push({ path: o.path, file: o.file, noindex: o.noindex, html: page(o) });
  const legal = (p, sections) => `<section class="sec"><div class="wrap legal">
    <p class="legal-note">${ic('i-file')}<span>Template text — to be reviewed by a qualified lawyer before publication. Last updated: ${UPDATED}.</span></p>
    <nav class="toc" aria-label="Contents"><b>Contents</b>${sections.map((s, i) => `<a href="${p}#s${i + 1}">${s[0]}</a>`).join('')}</nav>
    <div class="prose">${sections.map((s, i) => `<h2 id="s${i + 1}">${i + 1}. ${s[0]}</h2>${s[1]}`).join('')}</div>
  </div></section>`;

  /* ---------- Doktorlar ---------- */
  const DOCS = [
    { spec: 'hair', title: 'Hair Transplant Specialist', field: 'Dermatology', years: '[15]', langs: 'English, Turkish' },
    { spec: 'hair', title: 'Hair Transplant Surgeon', field: 'Plastic Surgery', years: '[12]', langs: 'English, German, Turkish' },
    { spec: 'dental', title: 'Consultant Dentist', field: 'Prosthodontics', years: '[14]', langs: 'English, Turkish' },
    { spec: 'dental', title: 'Oral & Implant Surgeon', field: 'Oral Surgery', years: '[18]', langs: 'English, Arabic, Turkish' },
    { spec: 'aesthetic', title: 'Consultant Aesthetic Surgeon', field: 'Plastic, Reconstructive & Aesthetic Surgery', years: '[20]', langs: 'English, French, Turkish' },
    { spec: 'aesthetic', title: 'Rhinoplasty Surgeon', field: 'Otorhinolaryngology', years: '[16]', langs: 'English, Russian, Turkish' },
    { spec: 'bariatric', title: 'Bariatric Surgeon', field: 'General Surgery', years: '[17]', langs: 'English, Turkish' },
    { spec: 'eye', title: 'Ophthalmologist', field: 'Refractive & Cataract Surgery', years: '[13]', langs: 'English, German, Turkish' },
    { spec: 'ivf', title: 'IVF Specialist', field: 'Obstetrics & Gynaecology', years: '[19]', langs: 'English, Arabic, Turkish' },
  ];
  const FILTERS = [['all', 'All'], ['hair', 'Hair'], ['dental', 'Dental'], ['aesthetic', 'Aesthetic'], ['bariatric', 'Bariatric'], ['eye', 'Eye'], ['ivf', 'IVF']];
  add({
    path: 'doctors/', title: 'Our Doctors – Experienced Specialists in Türkiye | MEDORA',
    desc: 'Meet the experienced, licensed doctors at MEDORA partner clinics and hospitals in Türkiye.',
    crumbs: [{ name: 'Doctors', path: 'doctors/' }],
    body: pageHero({ eyebrow: 'Doctors', h1: 'Our Doctors', lead: 'Licensed specialists at our partner clinics and hospitals, with years of experience treating international patients.' }) +
      `<section class="sec"><div class="wrap">
      <div class="filters" role="group" aria-label="Filter by specialty">${FILTERS.map(([k, v], i) => `<button class="chip js-filter${i ? '' : ' on'}" data-f="${k}" aria-pressed="${i ? 'false' : 'true'}">${v}</button>`).join('')}</div>
      <!-- Gerçek hekim adı, fotoğrafı, diploma no ve sertifikalarıyla değiştirin. Hekim adı yayınlanmadan önce hekimin yazılı onayı alınmalı. -->
      <div class="doc-grid">${DOCS.map((d) => `<article class="card doc-card" data-spec="${d.spec}">
        <div class="doc-ph" aria-hidden="true">${ic('i-user')}</div>
        <div class="doc-info"><h2>Dr. [Name Surname]</h2><p class="doc-title">${d.title}</p>
        <ul><li>${ic('i-clip')}<span>${d.field}</span></li><li>${ic('i-cal')}<span>${d.years} years of experience</span></li><li>${ic('i-lang')}<span>${d.langs}</span></li><li>${ic('i-shield')}<span>Authorized to practice in Türkiye</span></li></ul></div></article>`).join('')}</div>
      <div class="card cta-band"><div><h2>Not sure which doctor is right for you?</h2><p>Send your photos and history — our medical team matches you with the right specialist.</p></div><a href="./#assessment" class="btn btn-primary">${ic('i-cal')}<span data-i18n="cta.start">Start free assessment</span>${arrow}</a></div>
    </div></section>`,
  });

  /* ---------- Hasta portalı ---------- */
  add({
    path: 'portal/', noindex: true, title: 'Patient Portal – Sign In | MEDORA',
    desc: 'Sign in to the MEDORA patient portal to manage your schedule, documents, payments and follow-up.',
    crumbs: [{ name: 'Patient Portal', path: 'portal/' }],
    body: `<section class="sec"><div class="wrap portal">
      <div class="card login">
        <h1>Patient Portal</h1>
        <p class="muted">Sign in with the details sent by your patient coordinator.</p>
        <form class="js-portal" novalidate>
          <label class="fl" for="pEmail">E-mail</label><input id="pEmail" type="email" name="email" autocomplete="username" required>
          <label class="fl" for="pPass">Password</label><input id="pPass" type="password" name="password" autocomplete="current-password" required>
          <div class="form-msg" role="status" aria-live="polite"></div>
          <button class="btn btn-primary btn-block" type="submit">${ic('i-lock')}<span>Sign in</span></button>
        </form>
        <p class="muted small">No account yet? Your login details are created after your first consultation. <a href="./#assessment">Start a free assessment</a>.</p>
      </div>
      <div class="portal-feats">
        <h2>Everything about your journey in one secure place</h2>
        <ul class="feat-list">
          <li>${ic('i-cal')}<div><b>Your schedule</b><p>Flights, transfers, hotel and appointments day by day.</p></div></li>
          <li>${ic('i-file')}<div><b>Documents</b><p>Treatment plan, medical reports, guarantee certificate and invoices.</p></div></li>
          <li>${ic('i-coins')}<div><b>Payments</b><p>Deposit and balance status in your currency.</p></div></li>
          <li>${ic('i-chat')}<div><b>Messages</b><p>Chat with your coordinator in your language.</p></div></li>
          <li>${ic('i-camera')}<div><b>Follow-up photos</b><p>Upload control photos at 1, 3, 6 and 12 months.</p></div></li>
        </ul>
      </div>
    </div></section>`,
  });

  /* ---------- Takip ---------- */
  add({
    path: 'aftercare/', title: 'Aftercare & Guarantee – Support After You Return Home | MEDORA',
    desc: 'Remote follow-up at 1, 3, 6 and 12 months, written guarantees and complication support after your treatment in Türkiye.',
    crumbs: [{ name: 'Aftercare Support', path: 'aftercare/' }],
    body: pageHero({ eyebrow: 'Aftercare', h1: 'Aftercare Support', lead: 'Your care continues after you return home: scheduled online check-ups, a written guarantee and a clear plan if you need help.' }) +
      `<section class="sec"><div class="wrap">
      <div class="block"><h2>Your follow-up schedule</h2>
        <ol class="timeline timeline-h">
          <li><h3>Before you fly</h3><p>Final check, fit-to-fly report and a medical report in English with your medication list.</p></li>
          <li><h3>Week 1</h3><p>Message check-in from your coordinator; photo review where relevant.</p></li>
          <li><h3>Month 1</h3><p>Online video consultation with your doctor.</p></li>
          <li><h3>Months 3 & 6</h3><p>Progress photos or test results reviewed by the medical team.</p></li>
          <li><h3>Month 12</h3><p>Final review of your result.</p></li>
        </ol></div>
      <div class="block two">
        <div class="card pad"><h2>Written guarantee</h2><p>You receive a written guarantee for your treatment. Its scope and duration are stated in your treatment plan before you travel, for example for dental implants, crowns and hair transplant growth.</p></div>
        <div class="card pad"><h2>If something doesn’t feel right</h2><p>Contact your coordinator by WhatsApp or through the patient portal. The medical team reviews your photos or symptoms, and if needed arranges a check with a local doctor or a return visit, as described in your treatment agreement.</p>
          <p class="muted small">In a medical emergency, contact your local emergency services first.</p></div>
      </div>
      <div class="card cta-band"><div><h2>Send a follow-up photo</h2><p>Use the patient portal or WhatsApp — your coordinator answers in your language.</p></div><div class="row-btns"><a href="portal/" class="btn btn-primary">${ic('i-laptop')}<span>Patient Portal</span></a><a href="#" class="btn btn-outline js-wa">${ic('i-whatsapp')}<span>WhatsApp</span></a></div></div>
    </div></section>`,
  });

  /* ---------- SSS ---------- */
  const FAQ = [
    ['General', [
      { q: 'Why choose Türkiye for treatment?', a: 'Türkiye has a large number of experienced specialists and modern hospitals, shorter waiting times and all-inclusive packages that often cost less than treatment in many other countries.' },
      { q: 'Is MEDORA a clinic?', a: 'MEDORA is a health tourism service that works with licensed, authorized clinics and hospitals. Medical treatment is performed by the partner facility and its doctors; we organise your consultation, travel and coordination.' },
      { q: 'Which languages do you speak?', a: 'Our coordinators and interpreters support English, German, Arabic, Russian and French.' },
    ]],
    ['Before travel', [
      { q: 'How do I get a price?', a: 'Complete the free online assessment with your photos and history. The medical team reviews it and you receive a personal treatment plan and price, usually within 24 hours.' },
      { q: 'Do I need a visa?', a: 'Many citizens of the EU, the UK and Gulf countries can enter Türkiye visa-free or with an e-Visa for short stays. Rules change, so please check the official Turkish e-Visa website for your nationality. If you need a visa, we provide an invitation letter and appointment confirmation.', id: 'visa' },
      { q: 'Can someone travel with me?', a: 'Yes. Companions are welcome; you can add companion accommodation and tours to your package.' },
      { q: 'Should I book my own flights?', a: 'You can book your own flights or ask your coordinator for help. Please confirm your treatment dates with us before booking.' },
    ]],
    ['Payment', [
      { q: 'How do I pay?', a: 'A deposit secures your dates; the balance is paid at the clinic. Card payments and bank transfer are accepted. You receive an invoice for every payment.' },
      { q: 'Is the price fixed?', a: 'The price in your written treatment plan is fixed for the treatment described. If the doctor recommends a change after examining you, you will be informed and asked to agree before anything is done.' },
      { q: 'What if I need to cancel?', a: 'Cancellation and deposit refund rules are explained in your treatment agreement before you pay. [Add your cancellation policy here.]' },
    ]],
    ['During your stay', [
      { q: 'Will someone meet me at the airport?', a: 'Yes. A driver meets you at arrivals with your name sign and takes you to your hotel.' },
      { q: 'Is an interpreter included?', a: 'A medical interpreter is included in Premium and VIP packages and can be added to Standard.' },
      { q: 'Can I get halal food or a special diet?', a: 'Yes. Let us know in your assessment and we will arrange it with the hotel and hospital.' },
    ]],
    ['After you return', [
      { q: 'What follow-up do I get?', a: 'Online check-ups at 1, 3, 6 and 12 months, plus message support from your coordinator. See <a href="aftercare/">Aftercare Support</a>.' },
      { q: 'Will I get medical documents?', a: 'Yes. You receive a medical report in English, your medication list and, where applicable, a guarantee certificate.' },
    ]],
  ];
  const allFaq = FAQ.flatMap((c) => c[1]);
  add({
    path: 'faq/', title: 'Help & FAQs – Health Travel to Türkiye | MEDORA',
    desc: 'Answers about prices, visas, payment, travel, interpreters and aftercare for medical treatment in Türkiye.',
    crumbs: [{ name: 'Help & FAQs', path: 'faq/' }],
    schema: [faqSchema(allFaq)],
    body: pageHero({ eyebrow: 'Help', h1: 'Help & FAQs', lead: 'Everything you need to know before, during and after your treatment in Türkiye.' }) +
      `<section class="sec"><div class="wrap faq-page">
      <nav class="toc" aria-label="Topics"><b>Topics</b>${FAQ.map((c, i) => `<a href="faq/#c${i + 1}">${c[0]}</a>`).join('')}</nav>
      <div>${FAQ.map((c, i) => `<section class="block" id="c${i + 1}"><h2>${c[0]}</h2><div class="faq">${c[1].map((f) => `<details${f.id ? ` id="${f.id}"` : ''}><summary>${f.q}</summary><div>${f.a}</div></details>`).join('')}</div></section>`).join('')}
      <div class="card cta-band"><div><h2>Still have a question?</h2><p>Our coordinators answer 24/7 in your language.</p></div><div class="row-btns"><a href="contact/" class="btn btn-primary">${ic('i-chat')}<span>Contact us</span></a><a href="#" class="btn btn-outline js-wa">${ic('i-whatsapp')}<span>WhatsApp</span></a></div></div>
      </div>
    </div></section>`,
  });

  /* ---------- İletişim ---------- */
  add({
    path: 'contact/', title: 'Contact MEDORA – 24/7 Patient Coordination',
    desc: 'Contact MEDORA by WhatsApp, phone or e-mail. 24/7 patient coordination in English, German, Arabic, Russian and French.',
    crumbs: [{ name: 'Contact', path: 'contact/' }],
    body: pageHero({ eyebrow: 'Contact', h1: 'Contact us', lead: 'Our patient coordinators are available 24/7. For a treatment plan and price, the <a href="./#assessment">free assessment</a> is the fastest way.' }) +
      `<section class="sec"><div class="wrap contact-grid">
      <div class="contact-cards">
        <a class="card cc js-wa" href="#">${ic('i-whatsapp', 'xl')}<div><b>WhatsApp</b><span>Fastest reply, 24/7</span></div></a>
        <a class="card cc" href="tel:+900000000000">${ic('i-headset', 'xl')}<div><b>Phone</b><span>${PHONE}</span></div></a>
        <a class="card cc" href="mailto:${EMAIL.replace(/[[\]]/g, '')}">${ic('i-chat', 'xl')}<div><b>E-mail</b><span>${EMAIL}</span></div></a>
        <div class="card cc">${ic('i-building', 'xl')}<div><b>Office</b><span>${ADDRESS}</span></div></div>
      </div>
      <form class="card pad js-ajax" action="api/contact.php" method="post" novalidate>
        <h2>Send us a message</h2>
        <input type="text" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
        <div class="row2"><div><label class="fl" for="cName">Full name *</label><input id="cName" name="name" required maxlength="120" autocomplete="name"></div>
        <div><label class="fl" for="cEmail">E-mail *</label><input id="cEmail" type="email" name="email" required maxlength="200" autocomplete="email"></div></div>
        <div class="row2"><div><label class="fl" for="cPhone">Phone / WhatsApp</label><input id="cPhone" type="tel" name="phone" maxlength="40" autocomplete="tel"></div>
        <div><label class="fl" for="cTopic">Topic</label><select id="cTopic" name="topic"><option value="general">General question</option><option value="booking">Existing booking</option><option value="partnership">Partnership</option><option value="press">Press</option></select></div></div>
        <label class="fl" for="cMsg">Message *</label><textarea id="cMsg" name="message" rows="5" required maxlength="5000" placeholder="Please do not include medical details here — use the free assessment for health questions."></textarea>
        <label class="consent"><input type="checkbox" name="consent_privacy" value="1" required><span>I have read the <a href="privacy/" target="_blank">Privacy Policy</a>.</span></label>
        <div class="form-msg" role="status" aria-live="polite"></div>
        <button class="btn btn-primary" type="submit"><span>Send message</span>${arrow}</button>
      </form>
    </div></section>`,
  });

  /* ---------- Gizlilik ---------- */
  add({
    path: 'privacy/', title: 'Privacy Policy (KVKK & GDPR) | MEDORA',
    desc: 'How MEDORA collects, uses and protects your personal and health data under KVKK and the GDPR.',
    crumbs: [{ name: 'Privacy Policy', path: 'privacy/' }],
    body: pageHero({ eyebrow: 'Legal', h1: 'Privacy Policy', lead: 'Information notice under the Turkish Personal Data Protection Law No. 6698 (KVKK) and the EU General Data Protection Regulation (GDPR).' }) +
      legal('privacy/', [
        ['Data controller', `<p>${COMPANY}, ${ADDRESS} (“MEDORA”, “we”) is the data controller for the personal data described in this policy. Contact: <b>${KVKK_EMAIL}</b>. [If required: EU representative under GDPR Art. 27 — name and address.]</p>`],
        ['Data we collect', `<ul><li><b>Identity and contact data:</b> name, e-mail, phone, country, language.</li><li><b>Health data (special category):</b> treatment interest, health history, conditions, medications, photos and medical documents you send.</li><li><b>Travel data:</b> travel dates, companions, accommodation and service preferences, passport details where needed for bookings.</li><li><b>Financial data:</b> payment status and invoices. Card details are processed by the payment provider; we do not store them.</li><li><b>Technical data:</b> IP address, browser information and, with your consent, analytics cookies.</li></ul>`],
        ['Purposes and legal bases', `<ul><li>Preparing your assessment and treatment plan — <b>your explicit consent</b> for health data (KVKK Art. 6; GDPR Art. 9(2)(a)).</li><li>Organising travel, accommodation and transfers — performance of a contract (KVKK Art. 5(2)(c); GDPR Art. 6(1)(b)).</li><li>Invoicing and legal obligations — legal obligation (KVKK Art. 5(2)(ç); GDPR Art. 6(1)(c)).</li><li>Service quality, security and fraud prevention — legitimate interest (KVKK Art. 5(2)(f); GDPR Art. 6(1)(f)).</li><li>Marketing messages — only with your consent, which you can withdraw at any time.</li></ul>`],
        ['Who we share data with', `<p>Only as needed for your treatment and travel: partner clinics and hospitals and their doctors, hotels, transfer companies, interpreters, payment providers, IT and hosting providers bound by confidentiality, and public authorities where required by law. [List the hosting/CRM providers used.]</p>`],
        ['International transfers', `<p>Your treatment takes place in Türkiye, so data you send from abroad is transferred to Türkiye. Transfers are based on your explicit consent and/or appropriate safeguards such as standard contractual clauses, as required by KVKK Art. 9 and GDPR Chapter V.</p>`],
        ['How long we keep data', `<p>Assessment requests that do not lead to treatment are deleted after [12] months. Patient records are kept for the periods required by Turkish health and tax legislation [specify], then deleted or anonymised.</p>`],
        ['Security', `<p>Health data and photos are stored encrypted in transit (HTTPS) and in access-restricted storage outside the public website. Access is limited to authorised staff.</p>`],
        ['Your rights', `<p>Under KVKK Art. 11 and GDPR Arts. 15–22 you may request access, correction, deletion, restriction, data portability, object to processing, and withdraw consent at any time without affecting earlier processing. Send requests to <b>${KVKK_EMAIL}</b>; we reply within 30 days. You may also complain to the Turkish Personal Data Protection Authority (KVKK) or your local EU supervisory authority.</p>`],
        ['Changes', `<p>We may update this policy. The date at the top shows the latest version.</p>`],
      ]),
  });

  /* ---------- Çerezler ---------- */
  add({
    path: 'cookies/', title: 'Cookie Policy | MEDORA',
    desc: 'Which cookies the MEDORA website uses and how to manage your cookie preferences.',
    crumbs: [{ name: 'Cookie Policy', path: 'cookies/' }],
    body: pageHero({ eyebrow: 'Legal', h1: 'Cookie Policy', lead: 'We only use non-essential cookies with your permission.' }) +
      legal('cookies/', [
        ['What are cookies?', '<p>Cookies and similar technologies (such as local storage) are small files stored on your device that help a website work and remember your choices.</p>'],
        ['Cookies we use', `<div class="table-wrap"><table><thead><tr><th>Category</th><th>Purpose</th><th>Examples</th><th>Consent</th></tr></thead><tbody>
          <tr><td>Essential</td><td>Site security, your cookie choice, language and currency</td><td>medora_consent, medora_lang, medora_cur (local storage)</td><td>Not required</td></tr>
          <tr><td>Analytics</td><td>Understanding how visitors use the site</td><td>[Google Analytics 4: _ga, _ga_*]</td><td>Required</td></tr>
          <tr><td>Marketing</td><td>Measuring ad campaigns</td><td>[Meta Pixel: _fbp]</td><td>Required</td></tr>
          <tr><td>Embedded content</td><td>Videos (YouTube privacy-enhanced mode, loaded only when you press play)</td><td>[YouTube]</td><td>Loaded on click</td></tr></tbody></table></div>`],
        ['Managing your choice', '<p>Use <b>Cookie Settings</b> in the footer to change your choice at any time. You can also delete cookies in your browser settings.</p><p><button class="btn btn-outline js-cookie-open">Open cookie settings</button></p>'],
      ]),
  });

  /* ---------- Kullanım koşulları ---------- */
  add({
    path: 'terms/', title: 'Terms of Use | MEDORA',
    desc: 'Terms of use for the MEDORA website and health tourism coordination services.',
    crumbs: [{ name: 'Terms of Use', path: 'terms/' }],
    body: pageHero({ eyebrow: 'Legal', h1: 'Terms of Use' }) +
      legal('terms/', [
        ['About us', `<p>This website is operated by ${COMPANY}, holder of International Health Tourism Authorization Certificate No. [000000] issued by the Ministry of Health of the Republic of Türkiye.</p>`],
        ['Our role', '<p>MEDORA coordinates health tourism services. Medical diagnosis and treatment are provided by licensed partner clinics, hospitals and doctors, who are responsible for the medical services they deliver.</p>'],
        ['No medical advice', '<p>Information on this website is general and does not replace a medical consultation. Suitability for any treatment is decided by a doctor after examination.</p>'],
        ['Prices and estimates', '<p>Prices shown on the website and in the package calculator are indicative estimates. The binding price is the one in your written treatment plan, confirmed after the medical assessment.</p>'],
        ['Bookings, deposits and cancellations', '<p>[Describe deposit amount, payment terms, cancellation deadlines and refund rules.]</p>'],
        ['Liability', '<p>[Liability clauses — to be drafted by your lawyer in line with Turkish consumer law.]</p>'],
        ['Governing law', '<p>These terms are governed by the laws of the Republic of Türkiye. [Competent courts / consumer arbitration committees.] Mandatory consumer protection rules of your country of residence remain unaffected.</p>'],
      ]),
  });

  /* ---------- 404 ---------- */
  add({
    path: '', file: '404.html', base: '/', noindex: true, title: 'Page not found | MEDORA', desc: 'The page you are looking for could not be found.',
    body: `<section class="sec"><div class="wrap nf"><p class="eyebrow">404</p><h1>Page not found</h1><p class="page-lead">The page may have moved. Try one of these instead:</p>
      <div class="row-btns"><a href="./" class="btn btn-primary">Home</a><a href="treatments/" class="btn btn-outline">Treatments</a><a href="contact/" class="btn btn-outline">Contact</a></div></div></section>`,
  });

  return out;
};
