const QRCode = require('qrcode');
const mongoose = require('mongoose');
const { screeningGate, sendGate } = require('../utils/sanctionsScreening');
const Trainer = require('../models/Trainer');
const TrainerPayout = require('../models/TrainerPayout');
const TrainerEarning = require('../models/TrainerEarning');
const { roundMoney, isPositiveAmount, splitEarning, canChangePayoutStatus, withTransaction } = require('../utils/trainerLedger');
const User = require('../models/User');
const pick = require('../utils/pick');
const { audit } = require('../utils/audit');
const editable=['user','fullName','professionalTitle','bio','experience','specializations','qualifications','certifications','accreditations','languages','country','city','profileImage','socialLinks','availability','isActive','commissionRate'];
// The company's share of a trainer's gross earnings, in percent (0-100).
const invalidCommission=value=>value!==undefined&&(value===null||value===''||!Number.isFinite(Number(value))||Number(value)<0||Number(value)>100);
// All trainers, a page at a time, with the filters of the admin page: search
// (name, trainer ID, account name or email), active, verified, application.
const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const APPLICATION_STATUSES = ['pending', 'approved', 'rejected', 'under_review', 'suspended', 'expired', 'revoked'];
exports.getAllTrainers = async (req, res, next) => {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);
    const query = {};
    if (APPLICATION_STATUSES.includes(req.query.applicationStatus)) query.applicationStatus = req.query.applicationStatus;
    if (req.query.status === 'active') query.isActive = true;
    if (req.query.status === 'inactive') query.isActive = false;
    if (req.query.verified === 'true') query.isVerified = true;
    if (req.query.verified === 'false') query.isVerified = false;
    const search = String(req.query.search || '').trim().slice(0, 100);
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      const users = await User.find({ $or: [{ name: pattern }, { email: pattern }] }).select('_id').limit(500).lean();
      query.$or = [{ fullName: pattern }, { trainerId: pattern }, { user: { $in: users.map(user => user._id) } }];
    }
    const [data, total] = await Promise.all([
      Trainer.find(query).populate('user', 'name email role').sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
      Trainer.countDocuments(query)
    ]);
    res.json({ success: true, count: data.length, total, page, pages: Math.ceil(total / limit), data });
  } catch (e) { next(e); }
};
exports.getTrainerById=async(req,res,next)=>{try{const data=await Trainer.findById(req.params.id).populate('user','name email role');if(!data)return res.status(404).json({success:false,message:'Trainer not found'});res.json({success:true,data});}catch(e){next(e)}};
exports.createTrainer=async(req,res,next)=>{try{if(invalidCommission(req.body.commissionRate))return res.status(400).json({success:false,message:'commissionRate must be a number from 0 to 100'});const data=await Trainer.create({...pick(req.body,editable),applicationStatus:'pending',isVerified:false});res.status(201).json({success:true,data});}catch(e){next(e)}};
exports.updateTrainer=async(req,res,next)=>{try{if(invalidCommission(req.body.commissionRate))return res.status(400).json({success:false,message:'commissionRate must be a number from 0 to 100'});const before=await Trainer.findById(req.params.id).select('commissionRate');if(!before)return res.status(404).json({success:false,message:'Trainer not found'});const data=await Trainer.findByIdAndUpdate(req.params.id,pick(req.body,editable),{returnDocument:'after',runValidators:true});if(!data)return res.status(404).json({success:false,message:'Trainer not found'});if(req.body.commissionRate!==undefined&&Number(before.commissionRate)!==Number(data.commissionRate))await audit(req,'update_commission_rate','Trainer',data._id,{commissionRate:before.commissionRate},{commissionRate:data.commissionRate});res.json({success:true,data});}catch(e){next(e)}};
exports.deleteTrainer=async(req,res,next)=>{try{const data=await Trainer.findByIdAndDelete(req.params.id);if(!data)return res.status(404).json({success:false,message:'Trainer not found'});res.json({success:true});}catch(e){next(e)}};
exports.approveTrainer=async(req,res,next)=>{try{const trainer=await Trainer.findById(req.params.id);if(!trainer)return res.status(404).json({success:false,message:'Trainer not found'});const gate=await screeningGate('trainer',trainer._id);if(!gate.ok)return sendGate(res,gate);trainer.applicationStatus='approved';trainer.isVerified=true;trainer.verificationDate=new Date();trainer.reviewedBy=req.user._id;trainer.reviewDate=new Date();trainer.reviewNotes=req.body.notes;const base=process.env.FRONTEND_URL||process.env.PUBLIC_BASE_URL||'';trainer.verificationUrl=`${base}/verify/trainer/${trainer.trainerId}`;trainer.qrCode=await QRCode.toDataURL(trainer.verificationUrl,{errorCorrectionLevel:'H',margin:2});await trainer.save();await User.findByIdAndUpdate(trainer.user,{role:'trainer',$addToSet:{roles:'trainer'}});await audit(req,'trainer.approve','Trainer',trainer._id,null,{applicationStatus:trainer.applicationStatus,isVerified:trainer.isVerified});res.json({success:true,data:trainer});}catch(e){next(e)}};
exports.rejectTrainer=async(req,res,next)=>{try{const data=await Trainer.findByIdAndUpdate(req.params.id,{applicationStatus:'rejected',isVerified:false,reviewedBy:req.user._id,reviewDate:new Date(),reviewNotes:req.body.notes},{returnDocument:'after'});if(!data)return res.status(404).json({success:false,message:'Trainer not found'});res.json({success:true,data});}catch(e){next(e)}};
exports.getPendingApplications=async(req,res,next)=>{try{const page=Math.max(parseInt(req.query.page,10)||1,1);const limit=Math.min(Math.max(parseInt(req.query.limit,10)||20,1),100);const query={applicationStatus:{$in:['pending','under_review']}};if(req.query.search){const escaped=String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');query.$or=[{fullName:{$regex:escaped,$options:'i'}},{trainerId:{$regex:escaped,$options:'i'}}]}const [data,total]=await Promise.all([Trainer.find(query).populate('user','name email role').sort({applicationDate:-1,createdAt:-1}).skip((page-1)*limit).limit(limit),Trainer.countDocuments(query)]);res.json({success:true,count:data.length,total,page,pages:Math.ceil(total/limit),data});}catch(e){next(e)}};
exports.updateVerificationStatus=async(req,res,next)=>{try{const status=req.body.status|| (req.body.isVerified?'approved':'suspended');if(status==='approved'){if(!mongoose.Types.ObjectId.isValid(String(req.params.id))||!(await Trainer.exists({_id:req.params.id})))return res.status(404).json({success:false,message:'Trainer not found'});const gate=await screeningGate('trainer',req.params.id);if(!gate.ok)return sendGate(res,gate);}const data=await Trainer.findByIdAndUpdate(req.params.id,{applicationStatus:status,isVerified:status==='approved',reviewNotes:req.body.notes},{returnDocument:'after',runValidators:true});if(!data)return res.status(404).json({success:false,message:'Trainer not found'});res.json({success:true,data});}catch(e){next(e)}};
exports.getTrainerMetrics=async(req,res,next)=>{try{const trainer=await Trainer.findById(req.params.id);if(!trainer)return res.status(404).json({success:false,message:'Trainer not found'});res.json({success:true,data:{trainer,professional:{experience:trainer.experience,accreditations:trainer.accreditations?.length||0,verificationStatus:trainer.applicationStatus},financial:{totalEarnings:trainer.totalEarnings,pendingPayout:trainer.pendingPayout,totalPaidOut:trainer.totalPaidOut}}});}catch(e){next(e)}};
exports.getTrainerPayouts=async(req,res,next)=>{try{const data=await TrainerPayout.find({trainer:req.params.id}).sort({createdAt:-1});res.json({success:true,data});}catch(e){next(e)}};
// Records an amount earned by a trainer (for example a delivered course).
// The trainer's share, after the company's commission, is added to the
// pending payout balance.
exports.recordEarning = async (req, res, next) => {
  try {
    const { grossAmount, description, reference } = req.body || {};
    if (!isPositiveAmount(grossAmount)) {
      return res.status(400).json({ success: false, message: 'grossAmount must be a positive amount in USD' });
    }
    const text = typeof description === 'string' ? description.trim() : '';
    if (!text) {
      return res.status(400).json({ success: false, message: 'description is required' });
    }
    const data = await withTransaction(async session => {
      const trainer = await Trainer.findById(req.params.id).select('commissionRate').session(session || null);
      if (!trainer) return null;
      const split = splitEarning(grossAmount, trainer.commissionRate);
      const [earning] = await TrainerEarning.create([{
        trainer: trainer._id,
        ...split,
        commissionRate: trainer.commissionRate,
        currency: 'USD',
        description: text.slice(0, 500),
        reference: typeof reference === 'string' ? reference.trim().slice(0, 120) : undefined,
        recordedBy: req.user._id
      }], session ? { session } : undefined);
      await Trainer.updateOne(
        { _id: trainer._id },
        { $inc: { totalEarnings: split.trainerAmount, pendingPayout: split.trainerAmount } },
        session ? { session } : undefined
      );
      return earning;
    });
    if (!data) return res.status(404).json({ success: false, message: 'Trainer not found' });
    await audit(req, 'record_trainer_earning', 'Trainer', data.trainer, null, { grossAmount: data.grossAmount, commissionRate: data.commissionRate, trainerAmount: data.trainerAmount });
    res.status(201).json({ success: true, data });
  } catch (e) {
    next(e);
  }
};

exports.getTrainerEarnings = async (req, res, next) => {
  try {
    const data = await TrainerEarning.find({ trainer: req.params.id }).sort({ createdAt: -1 }).limit(200);
    res.json({ success: true, data });
  } catch (e) {
    next(e);
  }
};

// Creates a payout of at most the trainer's pending balance, in USD. The
// amount leaves the balance at once, so two payouts cannot spend it twice.
exports.createPayout = async (req, res, next) => {
  try {
    const payoutMethod = req.body?.payoutMethod || req.body?.method;
    if (!isPositiveAmount(req.body?.amount)) {
      return res.status(400).json({ success: false, message: 'amount must be a positive amount in USD' });
    }
    if (!['bank_transfer', 'paypal', 'stripe', 'other'].includes(payoutMethod)) {
      return res.status(400).json({ success: false, message: 'payoutMethod is required' });
    }
    if (req.body?.currency && req.body.currency !== 'USD') {
      return res.status(400).json({ success: false, message: 'Payouts are made in USD only' });
    }
    const amount = roundMoney(req.body.amount);
    const result = await withTransaction(async session => {
      const options = session ? { session, returnDocument: 'after' } : { returnDocument: 'after' };
      const trainer = await Trainer.findOneAndUpdate(
        { _id: req.params.id, pendingPayout: { $gte: amount } },
        { $inc: { pendingPayout: -amount } },
        options
      );
      if (!trainer) {
        const exists = await Trainer.exists({ _id: req.params.id });
        return { error: exists ? 'balance' : 'missing' };
      }
      try {
        const [payout] = await TrainerPayout.create([{
          trainer: trainer._id,
          amount,
          currency: 'USD',
          payoutMethod,
          notes: typeof req.body.notes === 'string' ? req.body.notes.slice(0, 1000) : undefined,
          status: 'pending',
          processedBy: req.user._id
        }], session ? { session } : undefined);
        return { payout };
      } catch (error) {
        // Without a transaction, give the amount back before failing.
        if (!session) await Trainer.updateOne({ _id: trainer._id }, { $inc: { pendingPayout: amount } });
        throw error;
      }
    });
    if (result.error === 'missing') return res.status(404).json({ success: false, message: 'Trainer not found' });
    if (result.error === 'balance') return res.status(400).json({ success: false, message: 'Payout amount exceeds the pending balance' });
    await audit(req, 'create_trainer_payout', 'TrainerPayout', result.payout._id, null, { amount, trainer: String(result.payout.trainer) });
    res.status(201).json({ success: true, data: result.payout });
  } catch (e) {
    next(e);
  }
};
// Moves a payout to its next status and keeps the trainer's balances in
// step: completed adds to the total paid out; failed or cancelled returns the
// amount to the pending balance. Completed, failed and cancelled are final.
exports.updatePayoutStatus = async (req, res, next) => {
  try {
    const status = req.body?.status;
    const current = await TrainerPayout.findById(req.params.payoutId);
    if (!current) return res.status(404).json({ success: false, message: 'Payout not found' });
    if (!canChangePayoutStatus(current.status, status)) {
      return res.status(400).json({ success: false, message: `A ${current.status} payout cannot be changed to ${status}` });
    }
    const data = await withTransaction(async session => {
      const options = session ? { session, returnDocument: 'after', runValidators: true } : { returnDocument: 'after', runValidators: true };
      const update = { status };
      if (typeof req.body.transactionId === 'string' && req.body.transactionId.trim()) update.transactionId = req.body.transactionId.trim();
      if (status === 'completed') {
        update.processedAt = new Date();
        update.processedBy = req.user._id;
      }
      const payout = await TrainerPayout.findOneAndUpdate(
        { _id: current._id, status: current.status },
        update,
        options
      );
      if (!payout) return null;
      const sessionOptions = session ? { session } : undefined;
      if (status === 'completed') {
        await Trainer.updateOne(
          { _id: payout.trainer },
          { $inc: { totalPaidOut: payout.amount }, $set: { lastPayoutDate: new Date() } },
          sessionOptions
        );
      } else if (status === 'failed' || status === 'cancelled') {
        await Trainer.updateOne({ _id: payout.trainer }, { $inc: { pendingPayout: payout.amount } }, sessionOptions);
      }
      return payout;
    });
    if (!data) return res.status(409).json({ success: false, message: 'The payout was changed by someone else; reload and try again' });
    await audit(req, 'update_trainer_payout_status', 'TrainerPayout', data._id, { status: current.status, amount: current.amount }, { status, amount: data.amount });
    res.json({ success: true, data });
  } catch (e) {
    next(e);
  }
};
exports.getAllPayouts=async(req,res,next)=>{try{const data=await TrainerPayout.find().populate('trainer').sort({createdAt:-1});res.json({success:true,data});}catch(e){next(e)}};
