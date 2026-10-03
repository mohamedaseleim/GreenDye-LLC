const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');

const envFile = path.resolve(__dirname, '../.env');

if (!fs.existsSync(envFile)) {
  throw new Error(`Environment file not found: ${envFile}`);
}

require('dotenv').config({
  path: envFile,
  override: true
});

const Service = require('../models/ConsultationService');

const services = [
  {
    slug: 'industrial-manufacturing-consultancy',
    name: {
      en: 'Industrial and Manufacturing Consultancy',
      ar: 'الاستشارات الصناعية والتصنيعية',
      fr: 'Conseil industriel et manufacturier'
    },
    summary: {
      en: 'Improve production, efficiency, maintenance, factory layout, and manufacturing performance.'
    },
    industries: ['manufacturing', 'industrial', 'factories'],
    clientTypes: ['organization', 'company', 'factory'],
    estimatedDuration: '2-12 weeks'
  },
  {
    slug: 'environmental-sustainability-consultancy',
    name: {
      en: 'Environmental and Sustainability Consultancy',
      ar: 'الاستشارات البيئية والاستدامة',
      fr: 'Conseil en environnement et durabilité'
    },
    summary: {
      en: 'Build practical environmental, resource-efficiency, waste, emissions, and sustainability programs.'
    },
    industries: ['environment', 'sustainability', 'energy'],
    clientTypes: ['individual', 'organization', 'company', 'factory'],
    estimatedDuration: '2-10 weeks'
  },
  {
    slug: 'quality-management-iso-systems',
    name: {
      en: 'Quality Management and ISO Systems',
      ar: 'إدارة الجودة ونظم الأيزو',
      fr: 'Management de la qualité et systèmes ISO'
    },
    summary: {
      en: 'Design and improve management systems, documentation, audits, corrective actions, and ISO readiness.'
    },
    industries: ['quality', 'iso', 'compliance'],
    clientTypes: ['organization', 'company', 'factory'],
    estimatedDuration: '4-16 weeks'
  },
  {
    slug: 'business-development-strategy',
    name: {
      en: 'Business Development and Strategy',
      ar: 'تطوير الأعمال والاستراتيجية',
      fr: 'Développement commercial et stratégie'
    },
    summary: {
      en: 'Develop market analysis, business models, strategic plans, partnerships, growth roadmaps, and KPIs.'
    },
    industries: ['business', 'strategy', 'growth'],
    clientTypes: ['individual', 'organization', 'company'],
    estimatedDuration: '2-8 weeks'
  },
  {
    slug: 'technical-scientific-consultancy',
    name: {
      en: 'Technical and Scientific Consultancy',
      ar: 'الاستشارات الفنية والعلمية',
      fr: 'Conseil technique et scientifique'
    },
    summary: {
      en: 'Provide technical studies, scientific reviews, diagnosis, data interpretation, and expert reports.'
    },
    industries: ['technical', 'science', 'research'],
    clientTypes: ['individual', 'organization', 'company', 'factory'],
    estimatedDuration: '1-12 weeks'
  },
  {
    slug: 'project-management',
    name: {
      en: 'Project Management',
      ar: 'إدارة المشروعات',
      fr: 'Gestion de projet'
    },
    summary: {
      en: 'Plan and govern scope, schedule, budget, risk, stakeholders, reporting, and project recovery.'
    },
    industries: ['projects', 'governance', 'delivery'],
    clientTypes: ['organization', 'company', 'factory'],
    estimatedDuration: 'Based on scope'
  },
  {
    slug: 'professional-accreditation',
    name: {
      en: 'Professional Accreditation',
      ar: 'الاعتماد المهني',
      fr: 'Accréditation professionnelle'
    },
    summary: {
      en: 'Develop competency, eligibility, assessment, governance, quality assurance, and accreditation frameworks.'
    },
    industries: ['accreditation', 'competency', 'assessment'],
    clientTypes: ['individual', 'organization', 'company'],
    estimatedDuration: '3-12 weeks'
  },
  {
    slug: 'digital-transformation',
    name: {
      en: 'Digital Transformation',
      ar: 'التحول الرقمي',
      fr: 'Transformation numérique'
    },
    summary: {
      en: 'Assess digital maturity and redesign processes, platforms, data governance, and adoption roadmaps.'
    },
    industries: ['digital', 'technology', 'operations'],
    clientTypes: ['organization', 'company', 'factory'],
    estimatedDuration: '3-16 weeks'
  },
  {
    slug: 'custom-consultancy-individuals',
    name: {
      en: 'Custom Consultancy for Individuals',
      ar: 'استشارات مخصصة للأفراد',
      fr: 'Conseil personnalisé pour les particuliers'
    },
    summary: {
      en: 'Provide tailored expert review, decision support, planning, documentation, and technical opinions.'
    },
    industries: ['individual', 'professional', 'custom'],
    clientTypes: ['individual'],
    estimatedDuration: '1-4 weeks'
  },
  {
    slug: 'institutional-consultancy-companies-factories',
    name: {
      en: 'Institutional Consultancy for Companies and Factories',
      ar: 'استشارات مؤسسية للشركات والمصانع',
      fr: 'Conseil institutionnel pour entreprises et usines'
    },
    summary: {
      en: 'Improve governance, operating models, policies, performance systems, and organizational transformation.'
    },
    industries: ['institutional', 'companies', 'factories'],
    clientTypes: ['organization', 'company', 'factory'],
    estimatedDuration: '4-20 weeks'
  }
];

function normalizeService(service) {
  return {
    ...service,
    description: { ...service.summary },
    deliveryModes: ['remote', 'onsite', 'hybrid'],
    pricingModel: 'proposal',
    currency: 'USD',
    isPublished: true
  };
}

async function validateServices() {
  const slugs = new Set();

  for (const source of services) {
    if (slugs.has(source.slug)) {
      throw new Error(`Duplicate slug in seed data: ${source.slug}`);
    }

    slugs.add(source.slug);

    const document = new Service(normalizeService(source));
    await document.validate();
  }
}

async function createBackup() {
  const backupDir = path.resolve(__dirname, '../../backups');
  fs.mkdirSync(backupDir, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(
    backupDir,
    `consultation-services-before-seed-${timestamp}.json`
  );

  const currentServices = await Service.find().lean();

  fs.writeFileSync(
    backupFile,
    JSON.stringify(currentServices, null, 2),
    { encoding: 'utf8', mode: 0o600 }
  );

  return {
    backupFile,
    existingCount: currentServices.length
  };
}

async function preview() {
  let existing = 0;
  let newServices = 0;

  for (const source of services) {
    const found = await Service.exists({ slug: source.slug });

    if (found) {
      existing += 1;
    } else {
      newServices += 1;
    }
  }

  console.log(JSON.stringify({
    mode: 'dry-run',
    database: mongoose.connection.name,
    environmentFile: envFile,
    proposed: services.length,
    existing,
    new: newServices,
    message: 'No database records were modified. Use --apply to execute.'
  }, null, 2));
}

async function applySeed() {
  const backup = await createBackup();

  let created = 0;
  let modified = 0;
  let unchanged = 0;

  for (const source of services) {
    const data = normalizeService(source);

    const result = await Service.updateOne(
      { slug: data.slug },
      { $set: data },
      {
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true
      }
    );

    if (result.upsertedCount === 1) {
      created += 1;
    } else if (result.modifiedCount === 1) {
      modified += 1;
    } else {
      unchanged += 1;
    }
  }

  console.log(JSON.stringify({
    mode: 'apply',
    database: mongoose.connection.name,
    environmentFile: envFile,
    backup: backup.backupFile,
    existingBeforeSeed: backup.existingCount,
    proposed: services.length,
    created,
    modified,
    unchanged
  }, null, 2));
}

async function main() {
  const apply = process.argv.includes('--apply');
  const unknownArguments = process.argv
    .slice(2)
    .filter(argument => argument !== '--apply' && argument !== '--dry-run');

  if (unknownArguments.length > 0) {
    throw new Error(`Unknown argument(s): ${unknownArguments.join(', ')}`);
  }

  if (!process.env.MONGODB_URI) {
    throw new Error(`MONGODB_URI is required in ${envFile}`);
  }

  await validateServices();
  await mongoose.connect(process.env.MONGODB_URI);

  if (apply) {
    await applySeed();
  } else {
    await preview();
  }
}

main()
  .catch(error => {
    console.error('[SEED ERROR]', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
