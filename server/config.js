import crypto from 'node:crypto';
import path from 'node:path';

const env = process.env;
// Seznam e-mailů: oddělené čárkou, středníkem, mezerou nebo novým řádkem (v Coolify jde vložit víc řádků).
const list = (v) => (v || '').split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);

export const config = {
  appName: env.APP_NAME || 'Kvízy ZŠ Moravský Beroun',
  // Krátký název pod ikonou na ploše telefonu (max. ~12 znaků).
  appShortName: env.APP_SHORT_NAME || 'Kvízy',
  // Popis pro vyhledávače (Google, Bing) a náhledy odkazů.
  appDescription: env.APP_DESCRIPTION || 'Školní kvízy, hlasování a procvičovací hry (Berounská koulovaná, rybaření, kavárna) pro žáky ZŠ Moravský Beroun. Žáci se připojí QR kódem, PINem nebo odkazem z tabule na tabletu, počítači i mobilním zařízení.',
  // Ověření vlastnictví webu v Google Search Console a Bing Webmaster Tools (obsah atributu content z meta značky).
  googleVerify: env.GOOGLE_SITE_VERIFICATION || '',
  bingVerify: env.BING_SITE_VERIFICATION || '',
  port: Number(env.PORT || 3000),
  // Veřejná adresa serveru – z ní se generuje QR kód a návratová URL pro Microsoft přihlášení.
  publicUrl: (env.PUBLIC_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, ''),
  dataDir: path.resolve(env.DATA_DIR || './data'),
  sessionSecret: env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  maxUploadMb: Number(env.MAX_UPLOAD_MB || 50),
  // Import prezentací: PowerPoint se převádí přes LibreOffice (v Docker obrazu je; jinde se hledá v obvyklých cestách).
  maxImportMb: Number(env.MAX_IMPORT_MB || 100),
  soffice: env.SOFFICE_PATH || '',

  ms: {
    tenantId: env.MS_TENANT_ID || '',
    clientId: env.MS_CLIENT_ID || '',
    clientSecret: env.MS_CLIENT_SECRET || '',
  },
  // Kdo je učitel: výčet e-mailů, regulární výraz nad e-mailem, nebo členství ve skupině Entra ID.
  roles: {
    adminEmails: list(env.ADMIN_EMAILS),
    teacherEmails: list(env.TEACHER_EMAILS),
    teacherEmailRegex: env.TEACHER_EMAIL_REGEX ? new RegExp(env.TEACHER_EMAIL_REGEX, 'i') : null,
    teacherGroupId: env.TEACHER_GROUP_ID || '',
  },
  // Přihlášení e-mailem a heslem bez Microsoftu (např. notebook za tunelem): "email:hash,email2:hash",
  // hash vytvoří `node scripts/heslo.mjs`. Role podle ADMIN_EMAILS / TEACHER_EMAILS, jinak učitel.
  localAccounts: Object.fromEntries((env.LOCAL_ACCOUNTS || '').split(',').map((x) => x.trim()).filter(Boolean)
    .map((x) => { const i = x.indexOf(':'); return [x.slice(0, i).trim().toLowerCase(), x.slice(i + 1).trim()]; })),
  // Pouze pro lokální zkoušení bez Microsoft účtu. Na produkci nikdy nezapínat.
  devLogin: env.DEV_LOGIN === 'true',

  // Nabídka předmětů v editoru (učitel může napsat i jiný). Přepsat lze proměnnou SUBJECTS="Matematika,Fyzika,…".
  subjects: env.SUBJECTS ? env.SUBJECTS.split(',').map((s) => s.trim()).filter(Boolean) : [
    'Český jazyk', 'Anglický jazyk', 'Německý jazyk', 'Ruský jazyk', 'Matematika', 'Fyzika', 'Chemie', 'Přírodopis',
    'Zeměpis', 'Dějepis', 'Výchova k občanství', 'Výchova ke zdraví', 'Informatika', 'Prvouka', 'Přírodověda', 'Vlastivěda',
    'Hudební výchova', 'Výtvarná výchova', 'Tělesná výchova', 'Pracovní činnosti', 'Třídnická hodina',
  ],
  // Ročníky 1–9 (ZŠ); GRADE_MAX=13 přidá 1.–4. ročník SŠ.
  gradeMax: Math.min(13, Math.max(1, Number(env.GRADE_MAX || 9))),

  ai: {
    anthropic: { apiKey: env.ANTHROPIC_API_KEY || '', model: env.ANTHROPIC_MODEL || 'claude-sonnet-5-5' },
    openai: {
      apiKey: env.OPENAI_API_KEY || '',
      model: env.OPENAI_MODEL || 'gpt-4o-mini',
      baseUrl: (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
    },
    azure: {
      apiKey: env.AZURE_OPENAI_API_KEY || '',
      endpoint: (env.AZURE_OPENAI_ENDPOINT || '').replace(/\/$/, ''),
      deployment: env.AZURE_OPENAI_DEPLOYMENT || '',
      apiVersion: env.AZURE_OPENAI_API_VERSION || '2024-10-21',
    },
    defaultProvider: env.AI_PROVIDER || '',
  },
};

export const msConfigured = () => Boolean(config.ms.tenantId && config.ms.clientId && config.ms.clientSecret);
