/**
 * Minimal event ABI ของ PetChain contract (contracts/PetChain.sol)
 * ใช้โดย indexer เพื่อ decode logs — เทียบกับ events จริงในไฟล์ contract เสมอ
 * ห้ามใส่ ABI ที่ไม่มีใน contract จริง
 */
const PETCHAIN_EVENTS_ABI = [
  'event PetRegistered(uint256 indexed petId, address indexed holder, bytes32 profileDigest)',
  'event AnimalVerified(uint256 indexed petId, address indexed vet, bytes32 chipToken)',
  'event OwnershipVerified(uint256 indexed petId, address indexed reviewer, bytes32 evidenceDigest)',
  'event CardIssued(uint256 indexed petId, uint64 indexed version, address indexed reviewer)',
  'event TransferRequested(uint256 indexed petId, address indexed from, address indexed to, uint64 expiry)',
  'event TransferAccepted(uint256 indexed petId, address indexed from, address indexed to, uint64 newVersion)',
  'event TransferCancelled(uint256 indexed petId, address indexed by)',
  'event MissingReported(uint256 indexed petId, bool missing, address indexed by)',
  'event DisputeOpened(uint256 indexed disputeId, uint256 indexed petId, address indexed claimant)',
  'event DisputeReviewed(uint256 indexed disputeId, address indexed reviewer, bool accepted)',
  'event ResolutionProposed(bytes32 indexed proposalId, uint256 indexed disputeId, uint8 outcome, address indexed proposer)',
  'event DisputeResolved(uint256 indexed disputeId, uint8 outcome, bytes32 reasonDigest)',
  'event RegistrationSuspended(uint256 indexed petId, bool suspended, address indexed by, string reason)',
  'event VerificationRevoked(uint256 indexed petId, address indexed by, bytes32 reasonDigest)',
  'event RoleChanged(address indexed account, bytes32 indexed role, bool granted, address indexed by)',
  'event GovernanceProposed(bytes32 indexed proposalId, uint8 action, address indexed proposer)',
  'event GovernanceProposalApproved(bytes32 indexed proposalId, address indexed approver)',
  'event CommitteeChanged(uint8 indexed seat, address indexed newMember)',
];

module.exports = { PETCHAIN_EVENTS_ABI };
