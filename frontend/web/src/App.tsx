import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface NodeData {
  id: string;
  name: string;
  encryptedValueHandle: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [nodes, setNodes] = useState<NodeData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addingNode, setAddingNode] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newNodeData, setNewNodeData] = useState({ name: "", value: "", description: "" });
  const [selectedNode, setSelectedNode] = useState<NodeData | null>(null);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [operationHistory, setOperationHistory] = useState<string[]>([]);
  const itemsPerPage = 5;

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
        addToHistory("FHEVM initialized");
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setNodes([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const nodesList: NodeData[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          nodesList.push({
            id: businessId,
            name: businessData.name,
            encryptedValueHandle: "",
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading node data:', e);
        }
      }
      setNodes(nodesList);
      addToHistory(`Loaded ${nodesList.length} nodes`);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setNodes([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const addToHistory = (message: string) => {
    setOperationHistory(prev => [`${new Date().toLocaleTimeString()}: ${message}`, ...prev.slice(0, 9)]);
  };

  const handleAddClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to add nodes" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Wait for FHEVM initialization" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowAddModal(true);
  };

  const addNode = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setAddingNode(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Encrypting and adding node..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      const value = parseInt(newNodeData.value) || 0;
      const businessId = `node-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, value);
      const tx = await contract.createBusinessData(
        businessId,
        newNodeData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        Math.floor(Math.random() * 100),
        Math.floor(Math.random() * 1000),
        newNodeData.description
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Node added successfully!" });
      addToHistory(`Added node: ${newNodeData.name}`);
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      setShowAddModal(false);
      setNewNodeData({ name: "", value: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setAddingNode(false); 
    }
  };

  const handleDecryptClick = async (nodeId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    await decryptData(nodeId);
  };

  const decryptData = async (nodeId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(nodeId);
      if (businessData.isVerified) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return Number(businessData.decryptedValue) || 0;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(nodeId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(nodeId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      addToHistory(`Decrypted node: ${nodeId}`);
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted and verified!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
  };

  const handleCheckAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
        addToHistory("Checked contract availability");
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      console.error('Error checking availability:', e);
    }
  };

  const filteredNodes = nodes.filter(node => 
    node.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    node.creator.toLowerCase().includes(searchTerm.toLowerCase()) ||
    node.description.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalPages = Math.ceil(filteredNodes.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const currentNodes = filteredNodes.slice(startIndex, startIndex + itemsPerPage);

  const totalNodes = nodes.length;
  const verifiedNodes = nodes.filter(n => n.isVerified).length;
  const totalContribution = nodes.reduce((sum, node) => sum + node.publicValue1, 0);
  const avgReputation = nodes.length > 0 ? (nodes.reduce((sum, node) => sum + node.publicValue2, 0) / nodes.length).toFixed(1) : "0";

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Initializing Grid Monitor...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Cipher DePIN Grid Monitor</h1>
          <p>FHE-Powered Resource Monitoring</p>
        </div>
        <div className="header-actions">
          <button onClick={handleCheckAvailable} className="check-btn">Check Contract</button>
          <button onClick={handleAddClick} className={`add-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}>+ Add Node</button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>

      <div className="main-content">
        <div className="left-panel">
          <div className="panel stats-panel">
            <h2>Grid Statistics</h2>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-label">Total Nodes</div>
                <div className="stat-value">{totalNodes}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Verified</div>
                <div className="stat-value">{verifiedNodes}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Contribution</div>
                <div className="stat-value">{totalContribution}</div>
              </div>
              <div className="stat-item">
                <div className="stat-label">Avg Reputation</div>
                <div className="stat-value">{avgReputation}</div>
              </div>
            </div>
          </div>

          <div className="panel chart-panel">
            <h2>Contribution Distribution</h2>
            <div className="chart-container">
              {nodes.slice(0, 5).map((node, index) => (
                <div key={node.id} className="chart-bar">
                  <div className="bar-label">{node.name.substring(0, 10)}</div>
                  <div className="bar-track">
                    <div 
                      className="bar-fill" 
                      style={{ width: `${Math.min(100, node.publicValue1)}%` }}
                    ></div>
                  </div>
                  <div className="bar-value">{node.publicValue1}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel history-panel">
            <h2>Operation History</h2>
            <div className="history-list">
              {operationHistory.map((entry, index) => (
                <div key={index} className="history-entry">{entry}</div>
              ))}
            </div>
          </div>
        </div>

        <div className="right-panel">
          <div className="panel nodes-panel">
            <div className="panel-header">
              <h2>DePIN Nodes</h2>
              <div className="header-controls">
                <input 
                  type="text" 
                  className="search-input" 
                  placeholder="Search nodes..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
                <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>
            
            <div className="nodes-list">
              {currentNodes.length === 0 ? (
                <div className="no-nodes">
                  <p>No nodes found</p>
                  <button onClick={handleAddClick} className="add-btn">Add First Node</button>
                </div>
              ) : currentNodes.map((node) => (
                <div className={`node-item ${selectedNode?.id === node.id ? "selected" : ""}`} key={node.id} onClick={() => setSelectedNode(node)}>
                  <div className="node-header">
                    <div className="node-name">{node.name}</div>
                    <div className={`node-status ${node.isVerified ? "verified" : "pending"}`}>
                      {node.isVerified ? "Verified" : "Pending"}
                    </div>
                  </div>
                  <div className="node-description">{node.description}</div>
                  <div className="node-meta">
                    <span>Creator: {node.creator.substring(0, 6)}...{node.creator.substring(38)}</span>
                    <span>Reputation: {node.publicValue2}</span>
                  </div>
                  <div className="node-actions">
                    <button 
                      className={`decrypt-btn ${node.isVerified ? 'verified' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDecryptClick(node.id);
                      }}
                      disabled={!isConnected || !isInitialized}
                    >
                      {node.isVerified ? "Verified" : "Decrypt"}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="pagination">
                <button 
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                >
                  Previous
                </button>
                <span>Page {currentPage} of {totalPages}</span>
                <button 
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {showAddModal && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h2>Add New Node</h2>
              <button onClick={() => setShowAddModal(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>Node Name</label>
                <input 
                  type="text" 
                  value={newNodeData.name} 
                  onChange={(e) => setNewNodeData({...newNodeData, name: e.target.value})} 
                  placeholder="Enter node name" 
                />
              </div>
              <div className="form-group">
                <label>Encrypted Value (Integer only)</label>
                <input 
                  type="number" 
                  value={newNodeData.value} 
                  onChange={(e) => setNewNodeData({...newNodeData, value: e.target.value})} 
                  placeholder="Enter encrypted value" 
                />
              </div>
              <div className="form-group">
                <label>Description</label>
                <input 
                  type="text" 
                  value={newNodeData.description} 
                  onChange={(e) => setNewNodeData({...newNodeData, description: e.target.value})} 
                  placeholder="Enter description" 
                />
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowAddModal(false)} className="cancel-btn">Cancel</button>
              <button onClick={addNode} disabled={addingNode || isEncrypting} className="submit-btn">
                {addingNode || isEncrypting ? "Adding..." : "Add Node"}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedNode && (
        <div className="modal-overlay">
          <div className="modal detail-modal">
            <div className="modal-header">
              <h2>Node Details</h2>
              <button onClick={() => setSelectedNode(null)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="detail-section">
                <h3>{selectedNode.name}</h3>
                <p>{selectedNode.description}</p>
                <div className="detail-grid">
                  <div className="detail-item">
                    <span>Creator</span>
                    <strong>{selectedNode.creator}</strong>
                  </div>
                  <div className="detail-item">
                    <span>Created</span>
                    <strong>{new Date(selectedNode.timestamp * 1000).toLocaleDateString()}</strong>
                  </div>
                  <div className="detail-item">
                    <span>Public Value 1</span>
                    <strong>{selectedNode.publicValue1}</strong>
                  </div>
                  <div className="detail-item">
                    <span>Public Value 2</span>
                    <strong>{selectedNode.publicValue2}</strong>
                  </div>
                  <div className="detail-item">
                    <span>Status</span>
                    <strong className={selectedNode.isVerified ? "verified" : "pending"}>
                      {selectedNode.isVerified ? "Verified" : "Pending"}
                    </strong>
                  </div>
                  {selectedNode.isVerified && (
                    <div className="detail-item">
                      <span>Decrypted Value</span>
                      <strong>{selectedNode.decryptedValue}</strong>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setSelectedNode(null)} className="cancel-btn">Close</button>
              {!selectedNode.isVerified && (
                <button 
                  onClick={() => handleDecryptClick(selectedNode.id)}
                  className="decrypt-btn"
                  disabled={!isConnected || !isInitialized}
                >
                  Decrypt Value
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;