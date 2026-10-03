const Certificate=require('../models/Certificate');
const Trainer=require('../models/Trainer');
const Consultant=require('../models/Consultant');
const maskIdentifier=require('../utils/maskIdentifier');

const certificateStatus=certificate=>certificate.expiryDate&&certificate.expiryDate<new Date()&&certificate.status==='active'?'expired':certificate.status;

exports.verifyCertificate=async(req,res,next)=>{try{
  const query={certificateId:req.params.certificateId,status:{$nin:['deleted','archived','draft']}};
  const certificate=await Certificate.findOne(query).select('certificateId verificationUrl certificateType source recipientName userName credentialTitle certificateLevel grade score assessorName traineeName courseTitle country +nationalId +passportNumber completionDate issueDate expiryDate status metadata.issuedBy metadata.scheme metadata.duration metadata.heldOn metadata.heldIn');
  if(!certificate)return res.status(404).json({success:false,verified:false,status:'not_found',message:'Credential not found'});
  const status=certificateStatus(certificate),verified=status==='active';
  const data={certificateId:certificate.certificateId,verificationUrl:certificate.verificationUrl,credentialType:certificate.certificateType,source:certificate.source,recipientName:certificate.recipientName||certificate.traineeName||certificate.userName,credentialTitle:certificate.credentialTitle||certificate.courseTitle,certificateLevel:certificate.certificateLevel,grade:certificate.grade,score:certificate.score,assessorName:certificate.assessorName,country:certificate.country,nationalIdMasked:maskIdentifier(certificate.nationalId,4),passportNumberMasked:maskIdentifier(certificate.passportNumber,3),completionDate:certificate.completionDate,issueDate:certificate.issueDate,expiryDate:certificate.expiryDate,status,issuedBy:certificate.metadata?.issuedBy,scheme:certificate.metadata?.scheme,duration:certificate.metadata?.duration,heldOn:certificate.metadata?.heldOn,heldIn:certificate.metadata?.heldIn};
  Object.keys(data).forEach(key=>data[key]===undefined&&delete data[key]);
  res.json({success:true,verified,status,message:verified?'Credential is valid':`Credential is ${status}`,data});
}catch(error){next(error)}};

exports.verifyTrainer=async(req,res,next)=>{try{
  const trainer=await Trainer.findOne({trainerId:req.params.trainerId}).select('trainerId fullName title bio expertise experience qualifications certifications specializations languages isVerified isActive applicationStatus verificationDate verificationUrl');
  if(!trainer)return res.status(404).json({success:false,verified:false,status:'not_found',message:'Trainer not found'});
  const verified=trainer.isActive&&trainer.applicationStatus==='approved';
  const status=!trainer.isActive?'inactive':verified?'approved':'unverified';
  const data=trainer.toObject();data.verificationStatus=status;
  const message=!trainer.isActive?'Trainer account is not active':verified?'Trainer is verified and active':'Trainer is not verified';
  res.json({success:true,verified,status,message,data});
}catch(error){next(error)}};

exports.verifyConsultant=async(req,res,next)=>{try{
  const consultant=await Consultant.findOne({consultantId:req.params.consultantId,isPublic:true}).select('consultantId fullName professionalTitle expertise industries yearsOfExperience verificationStatus accreditationNumber accreditationIssueDate accreditationExpiryDate verificationUrl');
  if(!consultant)return res.status(404).json({success:false,verified:false,status:'not_found',message:'Consultant not found'});
  const status=consultant.verificationStatus||'unverified';
  const expired=consultant.accreditationExpiryDate&&consultant.accreditationExpiryDate<new Date();
  const verified=!expired&&['approved','verified','active'].includes(String(status).toLowerCase());
  res.json({success:true,verified,status:expired?'expired':status,message:verified?'Consultant is verified':'Consultant is not verified',data:consultant});
}catch(error){next(error)}};
