// Minimal human-readable ABI ฝั่ง Owner + ผู้อ่านสาธารณะ — ยอดจาก contracts/PetChain.sol (main a309b08)
// ตรวจสิทธิ์อื่น (Vet/Reviewer) อยู่ใน features/admin/contract.js ของ rattanapon ไม่ซ้ำชุดควบคุม
export const ABI = [
  'function petCount() view returns (uint256)',
  'function registerPet(bytes32 profileDigest) returns (uint256 petId)',
  'function requestTransfer(uint256 petId,address recipient,uint64 expiry)',
  'function acceptTransfer(uint256 petId)',
  'function cancelTransfer(uint256 petId)',
  'function reportMissing(uint256 petId)',
  'function reportFound(uint256 petId)',
  'function openDispute(uint256 petId,bytes32 evidenceDigest) returns (uint256 disputeId)',
  'function getPet(uint256) view returns (address holder,uint8 identity,uint8 ownership,uint8 registration,uint8 lost,uint64 cardVersion)',
  'function getCardStatus(uint256) view returns (uint8 status,uint64 version)',
  'function getTransfer(uint256) view returns (address recipient,uint64 expiry,uint8 status)',
  'function getDispute(uint256) view returns (uint256 petId,address claimant,uint8 status,bool frozen)',
  'event PetRegistered(uint256 indexed petId,address indexed holder,bytes32 profileDigest)',
  'event TransferRequested(uint256 indexed petId,address indexed from,address indexed to,uint64 expiry)',
  'event TransferAccepted(uint256 indexed petId,address indexed from,address indexed to,uint64 newVersion)',
  'event TransferCancelled(uint256 indexed petId,address indexed by)',
  'event MissingReported(uint256 indexed petId,bool missing,address indexed by)',
  'event DisputeOpened(uint256 indexed disputeId,uint256 indexed petId,address indexed claimant)',
];
