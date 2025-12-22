pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract CipherDePINGridMonitor is ZamaEthereumConfig {
    
    // Struct to store node data
    struct NodeData {
        string nodeId;                  
        euint32 encryptedScore;        
        uint256 uptime;                
        uint256 resourceUsage;         
        string nodeType;               
        address owner;                 
        uint256 timestamp;             
        uint32 decryptedScore;         
        bool isVerified;               
    }
    
    // Mapping to store node data by node ID
    mapping(string => NodeData) public nodeData;
    
    // Array to store all node IDs
    string[] public nodeIds;
    
    // Events
    event NodeDataCreated(string indexed nodeId, address indexed owner);
    event DecryptionVerified(string indexed nodeId, uint32 decryptedScore);
    
    constructor() ZamaEthereumConfig() {
    }
    
    // Function to create node data
    function createNodeData(
        string calldata nodeId,
        string calldata nodeType,
        externalEuint32 encryptedScore,
        bytes calldata inputProof,
        uint256 uptime,
        uint256 resourceUsage
    ) external {
        require(bytes(nodeData[nodeId].nodeId).length == 0, "Node data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedScore, inputProof)), "Invalid encrypted input");
        
        nodeData[nodeId] = NodeData({
            nodeId: nodeId,
            encryptedScore: FHE.fromExternal(encryptedScore, inputProof),
            uptime: uptime,
            resourceUsage: resourceUsage,
            nodeType: nodeType,
            owner: msg.sender,
            timestamp: block.timestamp,
            decryptedScore: 0,
            isVerified: false
        });
        
        FHE.allowThis(nodeData[nodeId].encryptedScore);
        FHE.makePubliclyDecryptable(nodeData[nodeId].encryptedScore);
        
        nodeIds.push(nodeId);
        
        emit NodeDataCreated(nodeId, msg.sender);
    }
    
    // Function to verify decryption of node score
    function verifyDecryption(
        string calldata nodeId, 
        bytes memory abiEncodedClearScore,
        bytes memory decryptionProof
    ) external {
        require(bytes(nodeData[nodeId].nodeId).length > 0, "Node data does not exist");
        require(!nodeData[nodeId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(nodeData[nodeId].encryptedScore);
        
        FHE.checkSignatures(cts, abiEncodedClearScore, decryptionProof);
        
        uint32 decodedScore = abi.decode(abiEncodedClearScore, (uint32));
        
        nodeData[nodeId].decryptedScore = decodedScore;
        nodeData[nodeId].isVerified = true;
        
        emit DecryptionVerified(nodeId, decodedScore);
    }
    
    // Function to get encrypted score of a node
    function getEncryptedScore(string calldata nodeId) external view returns (euint32) {
        require(bytes(nodeData[nodeId].nodeId).length > 0, "Node data does not exist");
        return nodeData[nodeId].encryptedScore;
    }
    
    // Function to get node data
    function getNodeData(string calldata nodeId) external view returns (
        string memory nodeType,
        uint256 uptime,
        uint256 resourceUsage,
        address owner,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedScore
    ) {
        require(bytes(nodeData[nodeId].nodeId).length > 0, "Node data does not exist");
        NodeData storage data = nodeData[nodeId];
        
        return (
            data.nodeType,
            data.uptime,
            data.resourceUsage,
            data.owner,
            data.timestamp,
            data.isVerified,
            data.decryptedScore
        );
    }
    
    // Function to get all node IDs
    function getAllNodeIds() external view returns (string[] memory) {
        return nodeIds;
    }
    
    // Function to check if the contract is available
    function isAvailable() public pure returns (bool) {
        return true;
    }
}