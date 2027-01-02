const express=require('express'); const dotenv=require('dotenv'); const cors=require('cors'); const helmet=require('helmet'); const mongoSanitize=require('express-mongo-sanitize'); const rateLimit=require('express-rate-limit'); const hpp=require('hpp'); const compression=require('compression'); const morgan=require('morgan'); const path=require('path');
const {assertRequiredMigrations}=require('./utils/migrationGuard'); const languageMiddleware=require('./middleware/language'); const connectDB=require('./config/database'); const validateEnv=require('./config/validateEnv'); const errorHandler=require('./middleware/errorHandler'); const requestId=require('./middleware/requestId'); const {checkIPBlacklist}=require('./middleware/security'); const logger=require('./utils/logger'); const mongoose=require('mongoose');
dotenv.config(); validateEnv(); const app=express(); app.set('trust proxy',1); app.use(requestId); app.use(languageMiddleware); app.use(helmet({crossOriginResourcePolicy:{policy:'same-site'},contentSecurityPolicy:{directives:{defaultSrc:["'none'"],frameAncestors:["'none'"],baseUri:["'none'"],formAction:["'self'"]}}})); app.use(express.json({limit:'10mb'})); app.use(express.urlencoded({extended:true,limit:'10mb'})); app.use(cors({origin:process.env.FRONTEND_URL||'http://localhost:3000',credentials:true})); app.use(mongoSanitize()); app.use('/api/',rateLimit({windowMs:Number(process.env.RATE_LIMIT_WINDOW_MS)||900000,max:Number(process.env.RATE_LIMIT_MAX_REQUESTS)||100,standardHeaders:true,legacyHeaders:false,skip:req=>req.originalUrl.startsWith('/api/partner/')})); /* the partner API (routes/partnerRoutes.js) has its own limits per address and per key */ app.use(hpp()); app.use(compression()); if(process.env.NODE_ENV==='development')app.use(morgan('dev')); app.use(checkIPBlacklist); app.use('/public-uploads',express.static(path.join(__dirname,'public_uploads'),{dotfiles:'deny',index:false,fallthrough:false,maxAge:'1h'}));

// Public files used by CMS pages only.
app.use(
  '/uploads/page',
  express.static(
    path.join(__dirname, 'uploads', 'page'),
    {
      dotfiles: 'deny',
      index: false,
      fallthrough: false,
      maxAge: '1h',
      setHeaders: (res) => {
        res.setHeader(
          'X-Content-Type-Options',
          'nosniff'
        );
      }
    }
  )
);

app.use('/api/consulting-enhancements',require('./routes/consultingEnhancementsRoutes')); app.use('/api/project-files',require('./routes/projectDocumentRoutes')); app.use('/api/consulting-operations',require('./routes/consultingOperationsRoutes')); app.use('/api/auth',require('./routes/authRoutes')); app.use('/api/contact',require('./routes/contactRoutes')); app.use('/api/public-inquiries',require('./routes/publicInquiryRoutes'));app.use('/api/network-applications',require('./routes/networkApplicationRoutes')); app.use('/api/users',require('./routes/userRoutes')); app.use('/api/consulting',require('./routes/consultationRoutes')); app.use('/api/certificates',require('./routes/certificateRoutes')); app.use('/api/trainers',require('./routes/trainerRoutes')); app.use('/api/admin/trainers',require('./routes/adminTrainerRoutes')); app.use('/api/admin/consultants',require('./routes/adminConsultantRoutes')); app.use('/api/admin/screenings',require('./routes/adminScreeningRoutes')); app.use('/api/admin/backup',require('./routes/backupRoutes')); app.use('/api/admin/security',require('./routes/adminSecurityRoutes')); app.use('/api/admin/email-marketing',require('./routes/adminEmailMarketingRoutes')); app.use('/api/admin/payments',require('./routes/adminPaymentRoutes')); app.use('/api/admin/content-settings',require('./routes/contentSettingsRoutes')); app.use('/api/admin/cms',require('./routes/adminCMSRoutes')); app.use('/api/admin/interactive-pages',require('./routes/adminInteractivePageRoutes')); app.use('/api/admin/certificates',require('./routes/adminCertificateRoutes')); app.use('/api/verify',require('./routes/verifyRoutes')); app.use('/api/partner/v1',require('./routes/partnerRoutes')); app.use('/api/notifications',require('./routes/notificationRoutes')); app.use('/api/pages',require('./routes/pageRoutes')); app.use('/api/interactive-pages',require('./routes/interactivePageRoutes')); app.use('/api/announcements',require('./routes/announcementRoutes')); app.use('/api/settings',require('./routes/systemSettingsRoutes'));
app.get('/api/health',(req,res)=>res.json({success:true,status:'alive',timestamp:new Date().toISOString()})); const readiness=require('./utils/readiness');readiness.refresh();setInterval(()=>readiness.refresh().catch(error=>logger.warn('readiness.refresh.failed',{message:error.message})),60000).unref();
app.get('/api/ready',(req,res)=>{const database=mongoose.connection.readyState===1,{storage,tools,scanner,checkedAt}=readiness.state,ready=database&&storage&&tools&&scanner;res.status(ready?200:503).json({success:ready,status:ready?'ready':'not_ready',checks:{database,storage,tools,scanner},checkedAt,timestamp:new Date().toISOString()})});
app.get('/api/docs',(req,res)=>res.json({success:true,message:'GreenDye for Training and Consultancy API',version:'2.0.0',endpoints:{consulting:'/api/consulting',trainers:'/api/trainers',certificates:'/api/certificates',verification:'/api/verify',moodle:'External independent learning platform'}}));
app.use((req,res)=>{const {message}=require('./utils/messages');res.status(404).json({success:false,message:message(req.language,'notFound'),requestId:req.id})}); app.use(errorHandler);
const PORT=Number(process.env.PORT)||5000; let server;
const start=async()=>{await connectDB();await assertRequiredMigrations();server=app.listen(PORT,()=>logger.info('server.started',{port:PORT,environment:process.env.NODE_ENV}));require('./jobs/networkApplicationRetention').startRetentionJob();require('./jobs/cslScreening').startCslScreeningJob();server.keepAliveTimeout=65000;server.headersTimeout=66000;return server};
const shutdown=signal=>{logger.info('server.shutdown.started',{signal});const force=setTimeout(()=>process.exit(1),30000);force.unref();if(!server)return mongoose.disconnect().finally(()=>process.exit(0));server.close(async error=>{if(error){logger.error('server.shutdown.failed',{message:error.message});process.exit(1)}await mongoose.disconnect();logger.info('server.shutdown.complete');process.exit(0)})};
if(process.env.NODE_ENV!=='test')start().catch(error=>{logger.error('server.startup.failed',{message:error.message,stack:error.stack});process.exit(1)});
process.on('SIGTERM',()=>shutdown('SIGTERM'));process.on('SIGINT',()=>shutdown('SIGINT'));process.on('unhandledRejection',error=>{logger.error('process.unhandledRejection',{message:error?.message,stack:error?.stack});shutdown('unhandledRejection')});process.on('uncaughtException',error=>{logger.error('process.uncaughtException',{message:error.message,stack:error.stack});shutdown('uncaughtException')});
module.exports={app,start,get server(){return server}};
