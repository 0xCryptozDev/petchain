// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import "@openzeppelin/contracts/access/AccessControl.sol";
contract PetChain is AccessControl {
    bytes32 public constant VET_ROLE = keccak256("VET_ROLE");
    bytes32 public constant REVIEWER_ROLE = keccak256("REVIEWER_ROLE");
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    uint64 public constant PROPOSAL_TTL = 604800;
    uint8 public constant APPROVALS_REQUIRED = 2;
    enum IdentityStatus { Unverified, Verified, Uncertain }
    enum OwnershipStatus { Pending, Verified, Disputed, Rejected }
    enum RegistrationStatus { Pending, Active, Suspended, Revoked, Deceased }
    enum LostStatus { Normal, Missing }
    enum TransferStatus { None, Pending, Accepted, Cancelled, Expired }
    enum DisputeStatus { None, Submitted, UnderReview, Resolved, Unresolved, Rejected }
    enum GovAction { ReplaceCommitteeSeat, RevokeAnimalVerification }
    enum ResolutionOutcome { RejectClaim, ChangeHolder, MarkUnresolved }
    struct Pet {
        bytes32 profileDigest;
        address holder;
        bytes32 chipToken;
        IdentityStatus identity;
        OwnershipStatus ownership;
        RegistrationStatus registration;
        LostStatus lost;
        uint64 cardVersion;
        uint64 registeredAt;
        bool hasChipToken;
        bool exists;
    }
    struct TransferRequest {
        address recipient;
        uint64 expiry;
        TransferStatus status;
    }
    struct Dispute {
        uint256 petId;
        address claimant;
        bytes32 evidenceDigest;
        DisputeStatus status;
        OwnershipStatus prevOwnership;
        bool frozen;
        bool exists;
    }
    struct GovProposal {
        GovAction action;
        uint256 petId;
        address newMember;
        uint8 seat;
        bytes32 paramsDigest;
        uint64 expiry;
        uint8 approvals;
        bool executed;
    }
    struct ResolutionProposal {
        uint256 disputeId;
        ResolutionOutcome outcome;
        bytes32 reasonDigest;
        uint64 expiry;
        uint8 approvals;
        bool executed;
    }
    uint256 public petCount;
    uint256 public disputeCount;
    uint256 public govNonce;
    uint256 public resolutionNonce;
    mapping(uint256 => Pet) public pets;
    mapping(uint256 => TransferRequest) public transfers;
    mapping(uint256 => Dispute) public disputes;
    mapping(bytes32 => uint256) public chipTokenOwner;
    address[3] public committee;
    mapping(bytes32 => GovProposal) public govProposals;
    mapping(bytes32 => mapping(address => bool)) public govApproved;
    mapping(bytes32 => ResolutionProposal) public resolutionProposals;
    mapping(bytes32 => mapping(address => bool)) public resolutionApproved;
    event PetRegistered(uint256 indexed petId, address indexed holder, bytes32 profileDigest);
    event AnimalVerified(uint256 indexed petId, address indexed vet, bytes32 chipToken);
    event OwnershipVerified(uint256 indexed petId, address indexed reviewer, bytes32 evidenceDigest);
    event CardIssued(uint256 indexed petId, uint64 indexed version, address indexed reviewer);
    event TransferRequested(uint256 indexed petId, address indexed from, address indexed to, uint64 expiry);
    event TransferAccepted(uint256 indexed petId, address indexed from, address indexed to, uint64 newVersion);
    event TransferCancelled(uint256 indexed petId, address indexed by);
    event MissingReported(uint256 indexed petId, bool missing, address indexed by);
    event DisputeOpened(uint256 indexed disputeId, uint256 indexed petId, address indexed claimant);
    event DisputeReviewed(uint256 indexed disputeId, address indexed reviewer, bool accepted);
    event ResolutionProposed(bytes32 indexed proposalId, uint256 indexed disputeId, uint8 outcome, address indexed proposer);
    event DisputeResolved(uint256 indexed disputeId, uint8 outcome, bytes32 reasonDigest);
    event RegistrationSuspended(uint256 indexed petId, bool suspended, address indexed by, string reason);
    event VerificationRevoked(uint256 indexed petId, address indexed by, bytes32 reasonDigest);
    event RoleChanged(address indexed account, bytes32 indexed role, bool granted, address indexed by);
    event GovernanceProposed(bytes32 indexed proposalId, uint8 action, address indexed proposer);
    event GovernanceProposalApproved(bytes32 indexed proposalId, address indexed approver);
    event CommitteeChanged(uint8 indexed seat, address indexed newMember);
    error PetNotFound(uint256 petId);
    error DisputeNotFound(uint256 disputeId);
    error ProposalNotFound(bytes32 proposalId);
    error ProposalExpired(bytes32 proposalId);
    error ProposalAlreadyExecuted(bytes32 proposalId);
    error DuplicateApproval(bytes32 proposalId, address voter);
    error NotHolder(uint256 petId, address caller);
    error NotCommittee(address caller);
    error ChipTokenAlreadyBound(bytes32 chipToken, uint256 existingPetId);
    error InvalidStatus(uint256 petId, string reason);
    error InvalidDispute(uint256 disputeId, string reason);
    error InvalidParams(string reason);
    modifier onlyCommittee() {
        if (!_isCommittee(msg.sender)) revert NotCommittee(msg.sender);
        _;
    }
    constructor(address[3] memory _committee) {
        require(
            _committee[0] != address(0) &&
            _committee[1] != address(0) &&
            _committee[2] != address(0),
            "committee has zero address"
        );
        require(
            _committee[0] != _committee[1] &&
            _committee[0] != _committee[2] &&
            _committee[1] != _committee[2],
            "committee has duplicates"
        );
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(ADMIN_ROLE, msg.sender);
        committee = _committee;
    }
    function grantVet(address account) external onlyRole(ADMIN_ROLE) {
        _grantRole(VET_ROLE, account);
        emit RoleChanged(account, VET_ROLE, true, msg.sender);
    }
    function grantReviewer(address account) external onlyRole(ADMIN_ROLE) {
        _grantRole(REVIEWER_ROLE, account);
        emit RoleChanged(account, REVIEWER_ROLE, true, msg.sender);
    }
    function revokeRolePublic(address account, bytes32 role) external onlyRole(ADMIN_ROLE) {
        _revokeRole(role, account);
        emit RoleChanged(account, role, false, msg.sender);
    }
    function registerPet(bytes32 profileDigest) external returns (uint256 petId) {
        petId = ++petCount;
        pets[petId] = Pet({
            profileDigest: profileDigest,
            holder: msg.sender,
            chipToken: bytes32(0),
            identity: IdentityStatus.Unverified,
            ownership: OwnershipStatus.Pending,
            registration: RegistrationStatus.Pending,
            lost: LostStatus.Normal,
            cardVersion: 0,
            registeredAt: uint64(block.timestamp),
            hasChipToken: false,
            exists: true
        });
        emit PetRegistered(petId, msg.sender, profileDigest);
    }
    function verifyAnimal(uint256 petId, bytes32 chipToken, bytes32 evidenceDigest)
        external
        onlyRole(VET_ROLE)
    {
        Pet storage pet = _requirePet(petId);
        if (pet.hasChipToken) revert InvalidStatus(petId, "chip already verified");
        if (chipToken == bytes32(0)) revert InvalidStatus(petId, "empty chipToken");
        if (evidenceDigest == bytes32(0)) revert InvalidStatus(petId, "no evidence digest");
        if (chipTokenOwner[chipToken] != 0) {
            revert ChipTokenAlreadyBound(chipToken, chipTokenOwner[chipToken]);
        }
        pet.hasChipToken = true;
        pet.chipToken = chipToken;
        pet.identity = IdentityStatus.Verified;
        chipTokenOwner[chipToken] = petId;
        emit AnimalVerified(petId, msg.sender, chipToken);
    }
    function verifyOwnership(uint256 petId, bytes32 evidenceDigest) external onlyRole(REVIEWER_ROLE) {
        Pet storage pet = _requirePet(petId);
        if (pet.ownership == OwnershipStatus.Disputed) revert InvalidStatus(petId, "disputed");
        pet.ownership = OwnershipStatus.Verified;
        emit OwnershipVerified(petId, msg.sender, evidenceDigest);
    }
    function issueCard(uint256 petId) external onlyRole(REVIEWER_ROLE) {
        Pet storage pet = _requirePet(petId);
        if (pet.identity != IdentityStatus.Verified || pet.ownership != OwnershipStatus.Verified) {
            revert InvalidStatus(petId, "not fully verified");
        }
        pet.registration = RegistrationStatus.Active;
        unchecked { pet.cardVersion += 1; }
        emit CardIssued(petId, pet.cardVersion, msg.sender);
    }
    function requestTransfer(uint256 petId, address recipient, uint64 expiry) external {
        Pet storage pet = _requirePet(petId);
        if (msg.sender != pet.holder) revert NotHolder(petId, msg.sender);
        if (recipient == address(0) || recipient == msg.sender) revert InvalidStatus(petId, "bad recipient");
        if (expiry <= block.timestamp) revert InvalidStatus(petId, "expiry in the past");
        _requireTransferable(petId, pet);
        TransferRequest storage t = transfers[petId];
        if (t.status == TransferStatus.Pending) revert InvalidStatus(petId, "transfer already pending");
        transfers[petId] = TransferRequest({recipient: recipient, expiry: expiry, status: TransferStatus.Pending});
        emit TransferRequested(petId, msg.sender, recipient, expiry);
    }
    function acceptTransfer(uint256 petId) external {
        Pet storage pet = _requirePet(petId);
        TransferRequest storage t = transfers[petId];
        if (t.status != TransferStatus.Pending) revert InvalidStatus(petId, "no pending transfer");
        if (msg.sender != t.recipient) revert InvalidStatus(petId, "not designated recipient");
        if (block.timestamp > t.expiry) revert InvalidStatus(petId, "request expired");
        _requireTransferable(petId, pet);
        address previous = pet.holder;
        pet.holder = msg.sender;
        t.status = TransferStatus.Accepted;
        unchecked { pet.cardVersion += 1; }
        emit TransferAccepted(petId, previous, msg.sender, pet.cardVersion);
    }
    function cancelTransfer(uint256 petId) external {
        Pet storage pet = _requirePet(petId);
        if (msg.sender != pet.holder) revert NotHolder(petId, msg.sender);
        TransferRequest storage t = transfers[petId];
        if (t.status != TransferStatus.Pending) revert InvalidStatus(petId, "no pending transfer");
        t.status = TransferStatus.Cancelled;
        emit TransferCancelled(petId, msg.sender);
    }
    function reportMissing(uint256 petId) external {
        Pet storage pet = _requirePet(petId);
        if (msg.sender != pet.holder) revert NotHolder(petId, msg.sender);
        if (pet.lost == LostStatus.Missing) revert InvalidStatus(petId, "already missing");
        pet.lost = LostStatus.Missing;
        _cancelPendingTransfer(petId);
        emit MissingReported(petId, true, msg.sender);
    }
    function reportFound(uint256 petId) external {
        Pet storage pet = _requirePet(petId);
        if (msg.sender != pet.holder && !hasRole(VET_ROLE, msg.sender)) {
            revert InvalidStatus(petId, "not holder or vet");
        }
        if (pet.lost != LostStatus.Missing) revert InvalidStatus(petId, "not missing");
        pet.lost = LostStatus.Normal;
        emit MissingReported(petId, false, msg.sender);
    }
    function openDispute(uint256 petId, bytes32 evidenceDigest) external returns (uint256 disputeId) {
        _requirePet(petId);
        if (evidenceDigest == bytes32(0)) revert InvalidStatus(petId, "no evidence digest");
        disputeId = ++disputeCount;
        disputes[disputeId] = Dispute({
            petId: petId,
            claimant: msg.sender,
            evidenceDigest: evidenceDigest,
            status: DisputeStatus.Submitted,
            prevOwnership: OwnershipStatus.Pending,
            frozen: false,
            exists: true
        });
        emit DisputeOpened(disputeId, petId, msg.sender);
    }
    function reviewDispute(uint256 disputeId, bool accept) external onlyRole(REVIEWER_ROLE) {
        Dispute storage d = _requireDispute(disputeId);
        if (d.status != DisputeStatus.Submitted) revert InvalidDispute(disputeId, "not in Submitted");
        if (accept) {
            d.status = DisputeStatus.UnderReview;
            d.frozen = true;
            d.prevOwnership = pets[d.petId].ownership;
            pets[d.petId].ownership = OwnershipStatus.Disputed;
        } else {
            d.status = DisputeStatus.Rejected;
        }
        emit DisputeReviewed(disputeId, msg.sender, accept);
    }
    function proposeResolution(uint256 disputeId, ResolutionOutcome outcome, bytes32 reasonDigest)
        external
        onlyCommittee
        returns (bytes32 proposalId)
    {
        Dispute storage d = _requireDispute(disputeId);
        if (d.status != DisputeStatus.UnderReview) revert InvalidDispute(disputeId, "not under review");
        if (reasonDigest == bytes32(0)) revert InvalidDispute(disputeId, "no reason digest");
        proposalId = keccak256(abi.encode(disputeId, outcome, reasonDigest, ++resolutionNonce));
        resolutionProposals[proposalId] = ResolutionProposal({
            disputeId: disputeId,
            outcome: outcome,
            reasonDigest: reasonDigest,
            expiry: uint64(block.timestamp) + PROPOSAL_TTL,
            approvals: 0,
            executed: false
        });
        emit ResolutionProposed(proposalId, disputeId, uint8(outcome), msg.sender);
    }
    function approveResolution(bytes32 proposalId) external onlyCommittee {
        ResolutionProposal storage p = resolutionProposals[proposalId];
        _requireProposal(p.expiry, proposalId);
        if (p.executed) revert ProposalAlreadyExecuted(proposalId);
        if (resolutionApproved[proposalId][msg.sender]) revert DuplicateApproval(proposalId, msg.sender);
        resolutionApproved[proposalId][msg.sender] = true;
        unchecked { p.approvals += 1; }
        emit GovernanceProposalApproved(proposalId, msg.sender);
        if (p.approvals >= APPROVALS_REQUIRED) {
            p.executed = true;
            _executeResolution(p);
        }
    }
    function _executeResolution(ResolutionProposal storage p) internal {
        Dispute storage d = disputes[p.disputeId];
        Pet storage pet = pets[d.petId];
        bool othersActive = _hasActiveDispute(d.petId, p.disputeId);
        if (p.outcome == ResolutionOutcome.ChangeHolder) {
            _cancelPendingTransfer(d.petId);
            pet.holder = d.claimant;
            if (!othersActive) pet.ownership = OwnershipStatus.Verified;
            unchecked { pet.cardVersion += 1; }
        } else if (p.outcome == ResolutionOutcome.RejectClaim) {
            if (!othersActive) pet.ownership = d.prevOwnership;
        } else {
            pet.ownership = OwnershipStatus.Disputed;
        }
        d.frozen = false;
        d.status = (p.outcome == ResolutionOutcome.MarkUnresolved)
            ? DisputeStatus.Unresolved
            : DisputeStatus.Resolved;
        emit DisputeResolved(p.disputeId, uint8(p.outcome), p.reasonDigest);
    }
    function proposeGovernanceChange(
        GovAction action,
        uint256 petId,
        address newMember,
        uint8 seat,
        bytes32 paramsDigest
    ) external onlyCommittee returns (bytes32 proposalId) {
        if (action == GovAction.ReplaceCommitteeSeat) {
            if (seat > 2) revert InvalidParams("seat out of range");
            if (newMember == address(0) || _isCommittee(newMember)) revert InvalidParams("bad new member");
        } else if (action == GovAction.RevokeAnimalVerification) {
            _requirePet(petId);
        }
        if (paramsDigest == bytes32(0)) revert InvalidParams("no params digest");
        proposalId = keccak256(abi.encode(action, petId, newMember, seat, paramsDigest, ++govNonce));
        govProposals[proposalId] = GovProposal({
            action: action,
            petId: petId,
            newMember: newMember,
            seat: seat,
            paramsDigest: paramsDigest,
            expiry: uint64(block.timestamp) + PROPOSAL_TTL,
            approvals: 0,
            executed: false
        });
        emit GovernanceProposed(proposalId, uint8(action), msg.sender);
    }
    function approveGovernanceChange(bytes32 proposalId) external onlyCommittee {
        GovProposal storage p = govProposals[proposalId];
        _requireProposal(p.expiry, proposalId);
        if (p.executed) revert ProposalAlreadyExecuted(proposalId);
        if (govApproved[proposalId][msg.sender]) revert DuplicateApproval(proposalId, msg.sender);
        govApproved[proposalId][msg.sender] = true;
        unchecked { p.approvals += 1; }
        emit GovernanceProposalApproved(proposalId, msg.sender);
        if (p.approvals >= APPROVALS_REQUIRED) {
            p.executed = true;
            _executeGovernance(p);
        }
    }
    function _executeGovernance(GovProposal storage p) internal {
        if (p.action == GovAction.ReplaceCommitteeSeat) {
            committee[p.seat] = p.newMember;
            emit CommitteeChanged(p.seat, p.newMember);
        } else {
            Pet storage pet = pets[p.petId];
            pet.hasChipToken = false;
            if (pet.chipToken != bytes32(0)) delete chipTokenOwner[pet.chipToken];
            pet.chipToken = bytes32(0);
            pet.identity = IdentityStatus.Unverified;
            pet.registration = RegistrationStatus.Suspended;
            _cancelPendingTransfer(p.petId);
            emit VerificationRevoked(p.petId, msg.sender, p.paramsDigest);
        }
    }
    function suspendRegistration(uint256 petId, bool suspended, string calldata reason)
        external
        onlyRole(REVIEWER_ROLE)
    {
        Pet storage pet = _requirePet(petId);
        pet.registration = suspended ? RegistrationStatus.Suspended : RegistrationStatus.Active;
        if (suspended) _cancelPendingTransfer(petId);
        emit RegistrationSuspended(petId, suspended, msg.sender, reason);
    }
    function getPet(uint256 petId)
        external
        view
        returns (
            address holder,
            IdentityStatus identity,
            OwnershipStatus ownership,
            RegistrationStatus registration,
            LostStatus lost,
            uint64 cardVersion
        )
    {
        Pet storage pet = _requirePet(petId);
        return (pet.holder, pet.identity, pet.ownership, pet.registration, pet.lost, pet.cardVersion);
    }
    function getCardStatus(uint256 petId) external view returns (uint8 status, uint64 version) {
        Pet storage pet = _requirePet(petId);
        if (pet.registration == RegistrationStatus.Active && pet.cardVersion > 0) return (0, pet.cardVersion);
        if (pet.registration == RegistrationStatus.Suspended) return (1, pet.cardVersion);
        if (pet.registration == RegistrationStatus.Revoked) return (2, pet.cardVersion);
        return (3, pet.cardVersion);
    }
    function getTransfer(uint256 petId)
        external
        view
        returns (address recipient, uint64 expiry, TransferStatus status)
    {
        TransferRequest storage t = transfers[petId];
        return (t.recipient, t.expiry, t.status);
    }
    function getDispute(uint256 disputeId)
        external
        view
        returns (uint256 petId, address claimant, DisputeStatus status, bool frozen)
    {
        Dispute storage d = _requireDispute(disputeId);
        return (d.petId, d.claimant, d.status, d.frozen);
    }
    function getCommittee() external view returns (address[3] memory) {
        return committee;
    }
    function _isCommittee(address account) internal view returns (bool) {
        return account == committee[0] || account == committee[1] || account == committee[2];
    }
    function _requirePet(uint256 petId) internal view returns (Pet storage pet) {
        pet = pets[petId];
        if (!pet.exists) revert PetNotFound(petId);
    }
    function _requireDispute(uint256 disputeId) internal view returns (Dispute storage d) {
        d = disputes[disputeId];
        if (!d.exists) revert DisputeNotFound(disputeId);
    }
    function _requireProposal(uint64 expiry, bytes32 proposalId) internal view {
        if (expiry == 0) revert ProposalNotFound(proposalId);
        if (block.timestamp > expiry) revert ProposalExpired(proposalId);
    }
    function _requireTransferable(uint256 petId, Pet storage pet) internal view {
        if (pet.registration != RegistrationStatus.Active) revert InvalidStatus(petId, "registration not active");
        if (pet.lost == LostStatus.Missing) revert InvalidStatus(petId, "pet missing");
        if (pet.ownership == OwnershipStatus.Disputed) revert InvalidStatus(petId, "ownership disputed");
    }
    function _hasActiveDispute(uint256 petId, uint256 exceptDisputeId) internal view returns (bool) {
        for (uint256 i = 1; i <= disputeCount; ++i) {
            Dispute storage other = disputes[i];
            if (other.exists && other.petId == petId && i != exceptDisputeId
                && other.status == DisputeStatus.UnderReview) {
                return true;
            }
        }
        return false;
    }
    function _cancelPendingTransfer(uint256 petId) internal {
        TransferRequest storage t = transfers[petId];
        if (t.status == TransferStatus.Pending) {
            t.status = TransferStatus.Cancelled;
            emit TransferCancelled(petId, msg.sender);
        }
    }
}
