const Certificate=require('../models/Certificate');
const Trainer=require('../models/Trainer');
const Consultant=require('../models/Consultant');
const maskIdentifier=require('../utils/maskIdentifier');

const certificateStatus=certificate=>certificate.expiryDate&&certificate.expiryDate<new Date()&&certificate.status==='active'?'expired':certificate.status;

// Each lookup returns { statusCode, body }: the public verification pages
// and the partner API (controllers/partnerApiController.js) give the same
// answer for the same record.
const lookupCertificate=async certificateId=>{
  const query={certificateId:String(certificateId||''),status:{$nin:['deleted','archived','draft']}};
  const certificate=await Certificate.findOne(query).select('certificateId verificationUrl certificateType source recipientName userName credentialTitle certificateLevel grade score assessorName traineeName courseTitle country +nationalId +passportNumber completionDate issueDate expiryDate status metadata.issuedBy metadata.scheme metadata.duration metadata.heldOn metadata.heldIn');
  if(!certificate)return{statusCode:404,body:{success:false,verified:false,status:'not_found',message:'Credential not found'}};
  const status=certificateStatus(certificate),verified=status==='active';
  const data={certificateId:certificate.certificateId,verificationUrl:certificate.verificationUrl,credentialType:certificate.certificateType,source:certificate.source,recipientName:certificate.recipientName||certificate.traineeName||certificate.userName,credentialTitle:certificate.credentialTitle||certificate.courseTitle,certificateLevel:certificate.certificateLevel,grade:certificate.grade,score:certificate.score,assessorName:certificate.assessorName,country:certificate.country,nationalIdMasked:maskIdentifier(certificate.nationalId,4),passportNumberMasked:maskIdentifier(certificate.passportNumber,3),completionDate:certificate.completionDate,issueDate:certificate.issueDate,expiryDate:certificate.expiryDate,status,issuedBy:certificate.metadata?.issuedBy,scheme:certificate.metadata?.scheme,duration:certificate.metadata?.duration,heldOn:certificate.metadata?.heldOn,heldIn:certificate.metadata?.heldIn};
  Object.keys(data).forEach(key=>data[key]===undefined&&delete data[key]);
  return{statusCode:200,body:{success:true,verified,status,message:verified?'Credential is valid':`Credential is ${status}`,data}};
};

const lookupTrainer=async trainerId=>{
  const trainer=await Trainer.findOne({trainerId:String(trainerId||'')}).select('trainerId fullName title bio expertise experience qualifications certifications specializations languages isVerified isActive applicationStatus verificationDate verificationUrl');
  if(!trainer)return{statusCode:404,body:{success:false,verified:false,status:'not_found',message:'Trainer not found'}};
  const verified=trainer.isActive&&trainer.applicationStatus==='approved';
  const status=!trainer.isActive?'inactive':verified?'approved':'unverified';
  const data=trainer.toObject();data.verificationStatus=status;
  const message=!trainer.isActive?'Trainer account is not active':verified?'Trainer is verified and active':'Trainer is not verified';
  return{statusCode:200,body:{success:true,verified,status,message,data}};
};

const lookupConsultant=async consultantId=>{
  const consultant=await Consultant.findOne({consultantId:String(consultantId||''),isPublic:true}).select('consultantId fullName professionalTitle expertise industries yearsOfExperience verificationStatus accreditationNumber accreditationIssueDate accreditationExpiryDate verificationUrl');
  if(!consultant)return{statusCode:404,body:{success:false,verified:false,status:'not_found',message:'Consultant not found'}};
  const status=consultant.verificationStatus||'unverified';
  const expired=consultant.accreditationExpiryDate&&consultant.accreditationExpiryDate<new Date();
  const verified=!expired&&['approved','verified','active'].includes(String(status).toLowerCase());
  return{statusCode:200,body:{success:true,verified,status:expired?'expired':status,message:verified?'Consultant is verified':'Consultant is not verified',data:consultant}};
};

const answer=lookup=>param=>async(req,res,next)=>{try{const{statusCode,body}=await lookup(req.params[param]);res.status(statusCode).json(body)}catch(error){next(error)}};

exports.lookupCertificate=lookupCertificate;
exports.lookupTrainer=lookupTrainer;
exports.lookupConsultant=lookupConsultant;
exports.verifyCertificate=answer(lookupCertificate)('certificateId');
exports.verifyTrainer=answer(lookupTrainer)('trainerId');
exports.verifyConsultant=answer(lookupConsultant)('consultantId');
