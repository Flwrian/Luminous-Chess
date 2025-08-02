'use client';

import React, { useState, useCallback, useEffect } from 'react';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import { 
  ChevronLeft, 
  ChevronRight, 
  SkipBack, 
  SkipForward, 
  Play, 
  Pause, 
  Upload,
  RotateCcw,
  Download,
  Settings
} from 'lucide-react';

interface Move {
  san: string;
  from: string;
  to: string;
  promotion?: string;
  fen: string;
  moveNumber: number;
  isWhite: boolean;
  comment?: string;
  variations?: Move[][];
}

interface GameNode {
  move: Move | null;
  position: Chess;
  children: GameNode[];
  parent: GameNode | null;
  comment?: string;
  nags?: number[];
}

const ChessAnalysisBoard: React.FC = () => {
  const [game, setGame] = useState(new Chess());
  const [gamePosition, setGamePosition] = useState(new Chess());
  const [moveHistory, setMoveHistory] = useState<Move[]>([]);
  const [currentMoveIndex, setCurrentMoveIndex] = useState(-1);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isAutoPlay, setIsAutoPlay] = useState(false);
  const [pgnInput, setPgnInput] = useState('');
  const [showPgnModal, setShowPgnModal] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [moveTree, setMoveTree] = useState<GameNode | null>(null);
  const [currentNode, setCurrentNode] = useState<GameNode | null>(null);
  const [evaluationBar, setEvaluationBar] = useState(50); // 0-100, 50 = equal
  const [soundEnabled, setSoundEnabled] = useState(true);
  
  // AudioContext réutilisable
  const [audioContext, setAudioContext] = useState<AudioContext | null>(null);
  
  // Ref pour l'auto-scroll de l'historique
  const historyContainerRef = React.useRef<HTMLDivElement>(null);
  
  // État pour l'effet checkmate discret
  const [checkmateGlow, setCheckmateGlow] = useState(false);
  
  // État pour l'évaluation
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluationData, setEvaluationData] = useState<{[key: string]: number}>({});
  const [evaluationInfo, setEvaluationInfo] = useState<{[key: string]: {type: string, value: any}}>({});
  
  // Vérifier si le coup actuel est un checkmate
  const isCurrentMoveCheckmate = currentMoveIndex >= 0 && moveHistory[currentMoveIndex]?.san.includes('#');

  // Initialiser l'AudioContext une seule fois
  useEffect(() => {
    if (soundEnabled && !audioContext) {
      try {
        const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        setAudioContext(ctx);
      } catch (error) {
        console.warn('AudioContext non supporté:', error);
      }
    }
    
    return () => {
      // Nettoyer l'AudioContext lors du démontage
      if (audioContext && audioContext.state !== 'closed') {
        audioContext.close();
      }
    };
  }, [soundEnabled]);

  // Créer des sons réalistes de pièces d'échecs
  const createRealisticSound = useCallback((type: 'move' | 'capture' | 'check' | 'castle' | 'checkmate') => {
    if (!soundEnabled || !audioContext) return;
    
    try {
      // Reprendre le contexte si nécessaire
      if (audioContext.state === 'suspended') {
        audioContext.resume();
      }
      
      if (type === 'move') {
        // Son de pièce qui bouge - bruit blanc filtré court
        const bufferSize = audioContext.sampleRate * 0.08; // 80ms
        const buffer = audioContext.createBuffer(1, bufferSize, audioContext.sampleRate);
        const data = buffer.getChannelData(0);
        
        for (let i = 0; i < bufferSize; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.3));
        }
        
        const source = audioContext.createBufferSource();
        const filter = audioContext.createBiquadFilter();
        const gainNode = audioContext.createGain();
        
        source.buffer = buffer;
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(800, audioContext.currentTime);
        filter.Q.setValueAtTime(1, audioContext.currentTime);
        
        gainNode.gain.setValueAtTime(0.15, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.08);
        
        source.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        source.start();
        source.stop(audioContext.currentTime + 0.08);
        
      } else if (type === 'capture') {
        // Son de capture - plus sec et plus court
        const bufferSize = audioContext.sampleRate * 0.12; // 120ms
        const buffer = audioContext.createBuffer(1, bufferSize, audioContext.sampleRate);
        const data = buffer.getChannelData(0);
        
        for (let i = 0; i < bufferSize; i++) {
          const envelope = Math.exp(-i / (bufferSize * 0.2));
          data[i] = (Math.random() * 2 - 1) * envelope * (i < bufferSize * 0.1 ? 1.5 : 0.7);
        }
        
        const source = audioContext.createBufferSource();
        const filter = audioContext.createBiquadFilter();
        const gainNode = audioContext.createGain();
        
        source.buffer = buffer;
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1200, audioContext.currentTime);
        filter.Q.setValueAtTime(2, audioContext.currentTime);
        
        gainNode.gain.setValueAtTime(0.2, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.12);
        
        source.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        source.start();
        source.stop(audioContext.currentTime + 0.12);
        
      } else if (type === 'check') {
        // Son d'échec - tonalité distinctive
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        oscillator.frequency.setValueAtTime(880, audioContext.currentTime);
        oscillator.frequency.setValueAtTime(660, audioContext.currentTime + 0.1);
        oscillator.type = 'triangle';
        
        gainNode.gain.setValueAtTime(0.1, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.2);
        
        oscillator.start();
        oscillator.stop(audioContext.currentTime + 0.2);
        
      } else if (type === 'castle') {
        // Son de roque - double clic
        const createClick = (delay: number) => {
          const bufferSize = audioContext.sampleRate * 0.05;
          const buffer = audioContext.createBuffer(1, bufferSize, audioContext.sampleRate);
          const data = buffer.getChannelData(0);
          
          for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.4));
          }
          
          const source = audioContext.createBufferSource();
          const gainNode = audioContext.createGain();
          
          source.buffer = buffer;
          gainNode.gain.setValueAtTime(0.1, audioContext.currentTime + delay);
          
          source.connect(gainNode);
          gainNode.connect(audioContext.destination);
          
          source.start(audioContext.currentTime + delay);
        };
        
        createClick(0);
        createClick(0.08);
        
      } else if (type === 'checkmate') {
        // Son de checkmate - séquence épique
        const createTone = (freq: number, delay: number, duration: number, volume: number) => {
          const oscillator = audioContext.createOscillator();
          const gainNode = audioContext.createGain();
          
          oscillator.connect(gainNode);
          gainNode.connect(audioContext.destination);
          
          oscillator.frequency.setValueAtTime(freq, audioContext.currentTime + delay);
          oscillator.type = 'sine';
          
          gainNode.gain.setValueAtTime(0, audioContext.currentTime + delay);
          gainNode.gain.linearRampToValueAtTime(volume, audioContext.currentTime + delay + 0.1);
          gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + delay + duration);
          
          oscillator.start(audioContext.currentTime + delay);
          oscillator.stop(audioContext.currentTime + delay + duration);
        };
        
        // Séquence mélodique épique pour checkmate
        createTone(523, 0, 0.3, 0.15);    // Do
        createTone(659, 0.2, 0.3, 0.15);  // Mi
        createTone(784, 0.4, 0.3, 0.15);  // Sol
        createTone(1047, 0.6, 0.5, 0.2);  // Do aigu (finale)
        
        // Ajout d'harmoniques
        createTone(1047 * 1.5, 0.6, 0.5, 0.1); // Harmonique
        createTone(523 * 0.5, 0.6, 0.5, 0.1);  // Octave basse
      }
      
    } catch (error) {
      console.warn('Erreur audio:', error);
      // Réinitialiser l'AudioContext en cas d'erreur
      try {
        const newCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        setAudioContext(newCtx);
      } catch (resetError) {
        console.warn('Impossible de réinitialiser l\'audio:', resetError);
        setSoundEnabled(false); // Désactiver les sons en cas d'erreur persistante
      }
    }
  }, [soundEnabled, audioContext]);

  // Sons pour différentes actions
  const playMoveSound = () => createRealisticSound('move');
  const playCaptureSound = () => createRealisticSound('capture');
  const playCheckSound = () => createRealisticSound('check');
  const playCastleSound = () => createRealisticSound('castle');
  const playCheckmateSound = () => createRealisticSound('checkmate');
  const playNavigationSound = () => createRealisticSound('move'); // Son léger pour navigation
  const playStartEndSound = () => createRealisticSound('move');

  // Fonction pour évaluer une position avec votre API locale
  const evaluatePosition = useCallback(async (fen: string) => {
    // Éviter les évaluations en double
    if (evaluationData[fen] !== undefined) {
      return evaluationData[fen];
    }

    try {
      setIsEvaluating(true);
      
      // Décoder d'abord la FEN au cas où elle serait déjà encodée
      let cleanFen = fen;
      try {
        cleanFen = decodeURIComponent(fen);
      } catch (e) {
        // Si le décodage échoue, utiliser la FEN telle quelle
        cleanFen = fen;
      }
      
      // Utiliser votre API locale pour l'évaluation
      const response = await fetch(`http://127.0.0.1:5000/analyze?fen=${encodeURIComponent(cleanFen)}`, {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
        },
      });

      if (response.ok) {
        const data = await response.json();
        let evaluation = 50; // Position équilibrée par défaut

        // Traiter le score de votre API
        if (data.score && data.score.type === 'cp') {
          // Score en centipawns
          const centipawns = data.score.value;
          
          // Convertir en pourcentage (0-100%)
          // Utiliser une fonction sigmoïde pour mapper les centipawns sur 0-100%
          evaluation = Math.max(0, Math.min(100, 50 + (centipawns / 100) * 10));
          
        } else if (data.score && data.score.type === 'mate') {
          // Mat en X coups
          const mateInX = data.score.value;
          
          if (mateInX > 0) {
            // Mat pour les blancs en X coups
            // Plus le mat est proche, plus l'évaluation est extrême
            // Mat en 1 = 100%, mat en 5 = ~95%, etc.
            evaluation = Math.max(90, 100 - (mateInX - 1) * 2);
          } else {
            // Mat pour les noirs en X coups (valeur négative)
            // Plus le mat est proche, plus l'évaluation est proche de 0
            const absMateInX = Math.abs(mateInX);
            evaluation = Math.min(10, (absMateInX - 1) * 2);
          }
          
        } else if (data.isCheckmate) {
          // Position de mat immédiat (fallback si pas de score.type='mate')
          // Si bestMove existe, c'est un mat pour le camp qui a le trait
          evaluation = data.bestMove ? 100 : 0;
          
        } else if (data.isDraw || data.isStalemate) {
          // Match nul ou pat
          evaluation = 50;
        }

        // Sauvegarder l'évaluation
        setEvaluationData(prev => ({ ...prev, [fen]: evaluation }));
        
        // Sauvegarder les informations d'évaluation pour l'affichage
        let evalInfo = { type: 'cp', value: 0 };
        if (data.score?.type === 'mate') {
          evalInfo = { type: 'mate', value: data.score.value };
        } else if (data.score?.type === 'cp') {
          evalInfo = { type: 'cp', value: data.score.value };
        } else if (data.isCheckmate) {
          evalInfo = { type: 'checkmate', value: data.bestMove ? 'white' : 'black' };
        } else if (data.isDraw || data.isStalemate) {
          evalInfo = { type: 'draw', value: 'equal' };
        }
        setEvaluationInfo(prev => ({ ...prev, [fen]: evalInfo }));
        
        return evaluation;
      } else {
        console.warn('Erreur API locale:', response.status);
        // Fallback: évaluation basique basée sur le matériel
        return evaluateBasicMaterial(fen);
      }
    } catch (error) {
      console.warn('Erreur d\'évaluation:', error);
      // Fallback: évaluation basique
      return evaluateBasicMaterial(fen);
    } finally {
      setIsEvaluating(false);
    }
  }, [evaluationData]);

  // Évaluation basique basée sur le matériel (fallback)
  const evaluateBasicMaterial = useCallback((fen: string) => {
    const chess = new Chess(fen);
    const board = chess.board();
    
    const pieceValues: {[key: string]: number} = {
      'p': 1, 'n': 3, 'b': 3, 'r': 5, 'q': 9, 'k': 0,
      'P': 1, 'N': 3, 'B': 3, 'R': 5, 'Q': 9, 'K': 0
    };

    let whiteScore = 0;
    let blackScore = 0;

    board.forEach(row => {
      row.forEach(square => {
        if (square) {
          const piece = square.type;
          const isWhite = square.color === 'w';
          const value = pieceValues[isWhite ? piece.toUpperCase() : piece.toLowerCase()];
          
          if (isWhite) {
            whiteScore += value;
          } else {
            blackScore += value;
          }
        }
      });
    });

    const totalScore = whiteScore + blackScore;
    const evaluation = totalScore > 0 ? (whiteScore / totalScore) * 100 : 50;
    
    // Sauvegarder l'évaluation basique
    setEvaluationData(prev => ({ ...prev, [fen]: evaluation }));
    return evaluation;
  }, []);

  // Mettre à jour l'évaluation quand la position change
  useEffect(() => {
    const currentFen = gamePosition.fen();
    const cachedEval = evaluationData[currentFen];
    
    if (cachedEval !== undefined) {
      setEvaluationBar(cachedEval);
    } else {
      // Évaluer la position avec un délai pour éviter trop de requêtes
      const timer = setTimeout(() => {
        evaluatePosition(currentFen).then(evaluation => {
          setEvaluationBar(evaluation);
        });
      }, 300);
      
      return () => clearTimeout(timer);
    }
  }, [gamePosition, evaluationData, evaluatePosition]);

  // Obtenir les informations d'évaluation pour la position actuelle
  const getCurrentEvaluationInfo = () => {
    const currentFen = gamePosition.fen();
    return evaluationInfo[currentFen];
  };

  // Formater l'affichage de l'évaluation
  const formatEvaluationDisplay = () => {
    const evalInfo = getCurrentEvaluationInfo();
    
    if (!evalInfo) {
      // Affichage par défaut basé sur la barre d'évaluation
      if (evaluationBar > 60) {
        return '+' + ((evaluationBar - 50) / 10).toFixed(1);
      } else if (evaluationBar < 40) {
        return '-' + ((50 - evaluationBar) / 10).toFixed(1);
      } else {
        return '=';
      }
    }
    
    switch (evalInfo.type) {
      case 'mate':
        const mateInX = evalInfo.value;
        if (mateInX > 0) {
          return `#${mateInX}`; // Mat en X pour les blancs
        } else {
          return `#${mateInX}`; // Mat en X pour les noirs (déjà négatif)
        }
      case 'checkmate':
        return evalInfo.value === 'white' ? '#1' : '#-1';
      case 'draw':
        return '=';
      case 'cp':
        const centipawns = evalInfo.value;
        if (Math.abs(centipawns) < 10) {
          return '=';
        } else if (centipawns > 0) {
          return '+' + (centipawns / 100).toFixed(1);
        } else {
          return (centipawns / 100).toFixed(1);
        }
      default:
        // Fallback
        if (evaluationBar > 60) {
          return '+' + ((evaluationBar - 50) / 10).toFixed(1);
        } else if (evaluationBar < 40) {
          return '-' + ((50 - evaluationBar) / 10).toFixed(1);
        } else {
          return '=';
        }
    }
  };

  // Créer l'arbre de jeu à partir d'une partie
  const createGameTree = useCallback((chess: Chess): GameNode => {
    const rootNode: GameNode = {
      move: null,
      position: new Chess(),
      children: [],
      parent: null
    };

    const history = chess.history({ verbose: true });
    let currentNode = rootNode;

    history.forEach((move, index) => {
      const newPosition = new Chess();
      
      // Rejouer tous les coups jusqu'à ce point
      for (let i = 0; i <= index; i++) {
        newPosition.move(history[i]);
      }

      const gameMove: Move = {
        san: move.san,
        from: move.from,
        to: move.to,
        promotion: move.promotion,
        fen: newPosition.fen(),
        moveNumber: Math.ceil((index + 1) / 2),
        isWhite: move.color === 'w'
      };

      const newNode: GameNode = {
        move: gameMove,
        position: newPosition,
        children: [],
        parent: currentNode
      };

      currentNode.children.push(newNode);
      currentNode = newNode;
    });

    return rootNode;
  }, []);

  // Charger un PGN
  const loadPGN = useCallback((pgn: string) => {
    try {
      const newGame = new Chess();
      newGame.loadPgn(pgn);
      
      const history = newGame.history({ verbose: true });
      const moves: Move[] = history.map((move, index) => ({
        san: move.san,
        from: move.from,
        to: move.to,
        promotion: move.promotion,
        fen: move.after,
        moveNumber: Math.ceil((index + 1) / 2),
        isWhite: move.color === 'w'
      }));

      setGame(newGame);
      setMoveHistory(moves);
      setCurrentMoveIndex(-1);
      
      // Créer l'arbre de jeu
      const tree = createGameTree(newGame);
      setMoveTree(tree);
      setCurrentNode(tree);
      
      // Revenir à la position initiale
      const initialPosition = new Chess();
      setGamePosition(initialPosition);
      
      setPgnInput('');
      setShowPgnModal(false);
    } catch (error) {
      console.error('Erreur lors du chargement du PGN:', error);
      alert('PGN invalide. Veuillez vérifier le format.');
    }
  }, [createGameTree]);

  // Gestion du drag & drop de fichiers PGN
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    
    const files = Array.from(e.dataTransfer.files);
    const pgnFile = files.find(file => 
      file.name.toLowerCase().endsWith('.pgn') || 
      file.type === 'text/plain' ||
      file.type === 'application/vnd.chess-pgn'
    );
    
    if (pgnFile) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const pgnContent = event.target?.result as string;
        if (pgnContent) {
          loadPGN(pgnContent);
        }
      };
      reader.readAsText(pgnFile);
    } else {
      alert('Veuillez déposer un fichier PGN valide (.pgn)');
    }
  }, [loadPGN]);

  // Gestion de l'upload de fichier
  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const pgnContent = event.target?.result as string;
        if (pgnContent) {
          loadPGN(pgnContent);
        }
      };
      reader.readAsText(file);
    }
  }, [loadPGN]);

  // Navigation dans les coups
  const goToMove = useCallback((moveIndex: number, skipSound: boolean = false) => {
    if (moveIndex < -1 || moveIndex >= moveHistory.length) return;

    const previousIndex = currentMoveIndex;
    setCurrentMoveIndex(moveIndex);
    
    const newPosition = new Chess();
    for (let i = 0; i <= moveIndex; i++) {
      const move = moveHistory[i];
      newPosition.move({ from: move.from, to: move.to, promotion: move.promotion });
    }
    
    setGamePosition(newPosition);

    // Jouer un son si on change de position et que skipSound est false
    if (!skipSound && moveIndex !== previousIndex && soundEnabled) {
      if (moveIndex >= 0 && moveHistory[moveIndex]) {
        const move = moveHistory[moveIndex];
        
        // Déterminer le type de coup et jouer le bon son
        if (move.san.includes('#')) {
          // Checkmate - son épique !
          playCheckmateSound();
        } else if (move.san.includes('+')) {
          // Échec
          playCheckSound();
        } else if (move.san === 'O-O' || move.san === 'O-O-O') {
          // Roque
          playCastleSound();
        } else if (move.san.includes('x')) {
          // Capture
          playCaptureSound();
        } else {
          // Coup normal
          playMoveSound();
        }
      } else {
        playNavigationSound();
      }
    }
  }, [moveHistory, currentMoveIndex, soundEnabled]);

  // Auto-scroll vers le coup actuel dans l'historique
  const scrollToCurrentMove = useCallback(() => {
    if (historyContainerRef.current && currentMoveIndex >= 0) {
      const container = historyContainerRef.current;
      const moveElements = container.querySelectorAll('[data-move-index]');
      const currentMoveElement = moveElements[currentMoveIndex] as HTMLElement;
      
      if (currentMoveElement) {
        const containerRect = container.getBoundingClientRect();
        const elementRect = currentMoveElement.getBoundingClientRect();
        
        // Calculer la position relative de l'élément dans le container
        const elementTop = elementRect.top - containerRect.top + container.scrollTop;
        const elementHeight = elementRect.height;
        const containerHeight = container.clientHeight;
        
        // Centrer l'élément dans le container avec un offset pour les gradients
        const targetScrollTop = elementTop - (containerHeight / 2) + (elementHeight / 2);
        
        // Animation fluide de scroll
        container.scrollTo({
          top: Math.max(0, targetScrollTop),
          behavior: 'smooth'
        });
      }
    }
  }, [currentMoveIndex]);

  // Effect pour déclencher l'auto-scroll quand le coup change
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      scrollToCurrentMove();
    }, 100); // Petit délai pour laisser le DOM se mettre à jour
    
    return () => clearTimeout(timeoutId);
  }, [currentMoveIndex, scrollToCurrentMove]);

  // Effect pour l'animation checkmate discrète
  useEffect(() => {
    if (isCurrentMoveCheckmate) {
      setCheckmateGlow(true);
      const timer = setTimeout(() => {
        setCheckmateGlow(false);
      }, 2000); // Glow pendant 2 secondes
      
      return () => clearTimeout(timer);
    } else {
      setCheckmateGlow(false);
    }
  }, [isCurrentMoveCheckmate]);

  const goToStart = useCallback(() => {
    if (currentMoveIndex !== -1) {
      if (soundEnabled) playStartEndSound();
      goToMove(-1);
    }
  }, [currentMoveIndex, goToMove, soundEnabled]);
  
  const goToPrevious = useCallback(() => {
    if (currentMoveIndex > -1) {
      if (soundEnabled) playNavigationSound();
      goToMove(currentMoveIndex - 1);
    }
  }, [currentMoveIndex, goToMove, soundEnabled]);
  
  const goToNext = useCallback(() => {
    if (currentMoveIndex < moveHistory.length - 1) {
      const nextMove = moveHistory[currentMoveIndex + 1];
      if (soundEnabled) {
        // Jouer le son approprié selon le type de coup
        if (nextMove?.san.includes('#')) {
          playCheckmateSound();
        } else if (nextMove?.san.includes('+')) {
          playCheckSound();
        } else if (nextMove?.san === 'O-O' || nextMove?.san === 'O-O-O') {
          playCastleSound();
        } else if (nextMove?.san.includes('x')) {
          playCaptureSound();
        } else {
          playMoveSound();
        }
      }
      goToMove(currentMoveIndex + 1, true); // Skip sound car on l'a déjà joué
    }
  }, [currentMoveIndex, moveHistory, goToMove, soundEnabled]);
  
  const goToEnd = useCallback(() => {
    if (currentMoveIndex < moveHistory.length - 1) {
      if (soundEnabled) playStartEndSound();
      goToMove(moveHistory.length - 1);
    }
  }, [currentMoveIndex, moveHistory.length, goToMove, soundEnabled]);

  // Auto-play
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isAutoPlay && currentMoveIndex < moveHistory.length - 1) {
      interval = setInterval(() => {
        goToNext();
      }, 1000);
    } else if (isAutoPlay && currentMoveIndex >= moveHistory.length - 1) {
      setIsAutoPlay(false);
    }
    return () => clearInterval(interval);
  }, [isAutoPlay, currentMoveIndex, moveHistory.length, goToNext]);

  // Gestion des touches du clavier
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Ignorer si l'utilisateur tape dans un input/textarea
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }

      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault();
          goToPrevious();
          break;
        case 'ArrowRight':
          event.preventDefault();
          goToNext();
          break;
        case 'Home':
          event.preventDefault();
          goToStart();
          break;
        case 'End':
          event.preventDefault();
          goToEnd();
          break;
        case ' ': // Barre d'espace pour play/pause
          event.preventDefault();
          if (moveHistory.length > 0) {
            setIsAutoPlay(!isAutoPlay);
          }
          break;
        case 'f': // F pour flip (retourner l'échiquier)
        case 'F':
          event.preventDefault();
          setIsFlipped(!isFlipped);
          break;
        default:
          break;
      }
    };

    // Ajouter l'événement au document
    document.addEventListener('keydown', handleKeyDown);

    // Nettoyer l'événement lors du démontage
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [goToNext, goToPrevious, goToStart, goToEnd, isAutoPlay, setIsAutoPlay, moveHistory.length, isFlipped, setIsFlipped]);

  // Gestion des clics sur l'échiquier
  const onSquareClick = useCallback((square: string) => {
    // Reprendre l'AudioContext si nécessaire (requis par certains navigateurs)
    if (audioContext && audioContext.state === 'suspended') {
      audioContext.resume();
    }
    setSelectedSquare(selectedSquare === square ? null : square);
  }, [selectedSquare, audioContext]);

  // Exporter le PGN
  const exportPGN = () => {
    const pgn = game.pgn();
    const blob = new Blob([pgn], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'partie.pgn';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Styles customisés pour l'échiquier
  const customSquareStyles = selectedSquare ? {
    [selectedSquare]: { 
      backgroundColor: 'rgba(34, 197, 94, 0.8)',
      boxShadow: '0 0 20px rgba(34, 197, 94, 0.6), inset 0 0 20px rgba(34, 197, 94, 0.3)',
      border: '2px solid rgba(34, 197, 94, 0.9)'
    }
  } : {};

  return (
    <div 
      className="flex h-screen bg-gradient-to-br from-slate-950 via-gray-900 to-slate-950 relative overflow-hidden"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Background animé avec gradients sophistiqués */}
      <div className="absolute inset-0 bg-gradient-to-br from-emerald-950/20 via-transparent to-blue-950/20"></div>
      <div className="absolute inset-0 bg-gradient-to-tr from-purple-950/10 via-transparent to-amber-950/10"></div>
      
      {/* Effets de lumière animés */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-emerald-500/5 rounded-full blur-3xl animate-pulse"></div>
      <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-blue-500/5 rounded-full blur-3xl animate-pulse" style={{animationDelay: '2s'}}></div>
      <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-purple-500/3 rounded-full blur-3xl animate-pulse" style={{animationDelay: '4s'}}></div>
      {/* Overlay de drag & drop global */}
      {isDragOver && (
        <div className="fixed inset-0 bg-emerald-500/20 backdrop-blur-sm z-40 flex items-center justify-center">
          <div className="bg-emerald-500/90 text-white px-8 py-6 rounded-3xl shadow-2xl border border-emerald-400/50 animate-pulse">
            <div className="flex items-center gap-4">
              <Upload size={32} />
              <div>
                <h3 className="text-xl font-bold">Déposez votre fichier PGN</h3>
                <p className="text-emerald-100">Pour charger automatiquement la partie</p>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Panel de gauche - Échiquier */}
      <div className="flex-1 flex flex-col p-6 relative z-10">
        {/* Header avec animations */}
        <div className="flex justify-between items-center mb-6 bg-white/5 backdrop-blur-xl rounded-2xl p-4 border border-white/10 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-br from-emerald-400 to-emerald-600 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/30">
              <span className="text-white text-xl">♟️</span>
            </div>
            <h1 className="text-2xl font-bold bg-gradient-to-r from-white via-emerald-200 to-blue-200 bg-clip-text text-transparent">
              Chess Analyzer
            </h1>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => setSoundEnabled(!soundEnabled)}
              className={`group flex items-center gap-2 px-4 py-2.5 rounded-xl transition-all duration-300 shadow-lg hover:shadow-xl hover:scale-105 backdrop-blur-xl border ${
                soundEnabled 
                  ? 'bg-gradient-to-r from-amber-500/80 to-orange-500/80 hover:from-amber-400/90 hover:to-orange-400/90 text-white border-amber-400/30 shadow-amber-500/20' 
                  : 'bg-white/10 hover:bg-white/15 text-gray-300 hover:text-white border-white/20 hover:border-white/30'
              }`}
              title={soundEnabled ? 'Désactiver les sons' : 'Activer les sons'}
              onDoubleClick={() => {
                if (audioContext) {
                  audioContext.close();
                  setAudioContext(null);
                  setTimeout(() => {
                    try {
                      const newCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
                      setAudioContext(newCtx);
                    } catch (error) {
                      console.warn('Impossible de réinitialiser l\'audio:', error);
                    }
                  }, 100);
                }
              }}
            >
              <span className="text-lg group-hover:scale-110 transition-transform duration-200">🔊</span>
              <span className="font-medium">{soundEnabled ? 'ON' : 'OFF'}</span>
            </button>
            <button
              onClick={() => setShowPgnModal(true)}
              className="group flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-emerald-500/80 to-green-600/80 text-white rounded-xl hover:from-emerald-400/90 hover:to-green-500/90 transition-all duration-300 shadow-lg hover:shadow-xl hover:scale-105 backdrop-blur-xl border border-emerald-400/30 shadow-emerald-500/20"
            >
              <Upload size={18} className="group-hover:scale-110 transition-transform duration-200" />
              <span className="font-medium">Charger PGN</span>
            </button>
            <button
              onClick={() => setIsFlipped(!isFlipped)}
              className="group flex items-center gap-2 px-4 py-2.5 bg-white/10 text-white rounded-xl hover:bg-white/15 transition-all duration-300 shadow-lg hover:shadow-xl hover:scale-105 backdrop-blur-xl border border-white/20 hover:border-white/30"
            >
              <RotateCcw size={18} className="group-hover:rotate-180 transition-transform duration-500" />
              <span className="font-medium">Retourner</span>
            </button>
            <button
              onClick={exportPGN}
              className="group flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-blue-500/80 to-indigo-600/80 text-white rounded-xl hover:from-blue-400/90 hover:to-indigo-500/90 transition-all duration-300 shadow-lg hover:shadow-xl hover:scale-105 backdrop-blur-xl border border-blue-400/30 shadow-blue-500/20"
            >
              <Download size={18} className="group-hover:scale-110 transition-transform duration-200" />
              <span className="font-medium">Exporter</span>
            </button>
          </div>
        </div>

        {/* Modal PGN moderne avec drag & drop */}
        {showPgnModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-lg z-50 flex items-center justify-center p-4">
            <div className="bg-white/10 backdrop-blur-xl rounded-3xl shadow-2xl border border-white/20 w-full max-w-2xl animate-in zoom-in-95 duration-300">
              {/* Header du modal */}
              <div className="p-6 border-b border-white/20">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-gradient-to-br from-emerald-500/80 to-green-600/80 rounded-xl flex items-center justify-center backdrop-blur-xl shadow-lg shadow-emerald-500/30">
                      <Upload size={20} className="text-white" />
                    </div>
                    <div>
                      <h2 className="text-xl font-bold text-white">Charger une partie</h2>
                      <p className="text-sm text-gray-300">Importez un fichier PGN ou collez le contenu</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setShowPgnModal(false)}
                    className="p-2 text-gray-300 hover:text-white hover:bg-white/10 rounded-xl transition-all duration-200 backdrop-blur-xl"
                  >
                    <span className="text-xl">×</span>
                  </button>
                </div>
              </div>

              {/* Zone de drag & drop */}
              <div className="p-6 space-y-6">
                <div 
                  className={`relative border-2 border-dashed rounded-2xl p-8 transition-all duration-300 backdrop-blur-xl ${
                    isDragOver 
                      ? 'border-emerald-400/80 bg-emerald-500/20 scale-[1.02] shadow-lg shadow-emerald-500/30' 
                      : 'border-white/30 hover:border-white/40 bg-white/5'
                  }`}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                >
                  <div className="text-center">
                    <div className={`w-16 h-16 mx-auto mb-4 rounded-2xl flex items-center justify-center transition-all duration-300 backdrop-blur-xl ${
                      isDragOver 
                        ? 'bg-emerald-500/80 text-white scale-110 shadow-lg shadow-emerald-500/40' 
                        : 'bg-white/10 text-gray-300 border border-white/20'
                    }`}>
                      <Upload size={32} />
                    </div>
                    <h3 className="text-lg font-semibold text-white mb-2">
                      {isDragOver ? 'Déposez votre fichier PGN' : 'Glissez-déposez votre fichier PGN'}
                    </h3>
                    <p className="text-gray-300 mb-4">
                      Formats supportés: .pgn, .txt
                    </p>
                    <label className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-blue-500/80 to-indigo-600/80 text-white rounded-xl hover:from-blue-400/90 hover:to-indigo-500/90 transition-all duration-300 cursor-pointer shadow-lg hover:shadow-xl hover:scale-105 backdrop-blur-xl border border-blue-400/30 shadow-blue-500/20">
                      <Upload size={18} />
                      <span className="font-medium">Parcourir les fichiers</span>
                      <input
                        type="file"
                        accept=".pgn,.txt"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {/* Séparateur */}
                <div className="flex items-center gap-4">
                  <div className="flex-1 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"></div>
                  <span className="text-gray-300 text-sm font-medium bg-white/10 px-3 py-1 rounded-full backdrop-blur-xl border border-white/20">OU</span>
                  <div className="flex-1 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"></div>
                </div>

                {/* Zone de texte PGN */}
                <div className="space-y-4">
                  <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                    <span className="w-6 h-6 bg-gradient-to-br from-purple-500/80 to-indigo-600/80 rounded-lg flex items-center justify-center text-sm backdrop-blur-xl shadow-lg shadow-purple-500/20">📝</span>
                    Coller le PGN
                  </h3>
                  <textarea
                    value={pgnInput}
                    onChange={(e) => setPgnInput(e.target.value)}
                    placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5..."
                    className="w-full h-40 p-4 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400 focus:border-emerald-500/50 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none transition-all duration-300 resize-none font-mono text-sm backdrop-blur-xl"
                  />
                </div>

                {/* Boutons d'action */}
                <div className="flex gap-3">
                  <button
                    onClick={() => loadPGN(pgnInput)}
                    disabled={!pgnInput.trim()}
                    className="flex-1 px-6 py-3 bg-gradient-to-r from-emerald-500/80 to-green-600/80 text-white rounded-xl hover:from-emerald-400/90 hover:to-green-500/90 disabled:from-gray-600/50 disabled:to-gray-700/50 disabled:text-gray-400 transition-all duration-300 font-medium shadow-lg hover:shadow-xl hover:scale-[1.02] disabled:hover:scale-100 disabled:cursor-not-allowed backdrop-blur-xl border border-emerald-400/30 disabled:border-gray-600/30 shadow-emerald-500/20"
                  >
                    Charger la partie
                  </button>
                  <button
                    onClick={() => setShowPgnModal(false)}
                    className="px-6 py-3 bg-white/10 text-white rounded-xl hover:bg-white/15 transition-all duration-300 font-medium shadow-lg hover:shadow-xl hover:scale-[1.02] backdrop-blur-xl border border-white/20 hover:border-white/30"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Échiquier avec barre d'évaluation */}
        <div className="flex-1 flex items-center justify-center relative">
          <div className="flex items-center gap-6 max-w-full">
            {/* Barre d'évaluation verticale */}
            <div className="flex flex-col items-center">
              <div className="mb-3">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 bg-gradient-to-br from-yellow-500/80 to-orange-600/80 rounded-lg flex items-center justify-center backdrop-blur-xl shadow-lg shadow-yellow-500/20">
                    <span className="text-white text-xs">⚖️</span>
                  </div>
                  <span className="text-sm font-bold bg-gradient-to-r from-white to-gray-300 bg-clip-text text-transparent">Éval</span>
                  {/* {isEvaluating && (
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
                  )} */}
                </div>
              </div>
              
              {/* Barre verticale */}
              <div className="relative w-8 h-96 bg-gradient-to-b from-gray-900 via-gray-700 to-gray-900 rounded-2xl overflow-hidden shadow-inner border border-white/20 backdrop-blur-xl">
                <div 
                  className={`absolute bottom-0 left-0 w-full transition-all duration-500 ease-out shadow-lg ${
                    (() => {
                      const evalInfo = getCurrentEvaluationInfo();
                      if (evalInfo?.type === 'mate') {
                        // Mat en X - couleur plus intense
                        return evalInfo.value > 0 
                          ? 'bg-gradient-to-t from-green-300 via-green-400 to-gray-900 shadow-green-400/50'
                          : 'bg-gradient-to-t from-gray-900 via-red-600 to-red-400 shadow-red-400/50';
                      } else if (evalInfo?.type === 'checkmate') {
                        // Mat immédiat - couleur très intense
                        return evalInfo.value === 'white'
                          ? 'bg-gradient-to-t from-white via-green-300 to-gray-900 shadow-green-300/60'
                          : 'bg-gradient-to-t from-gray-900 via-red-500 to-red-300 shadow-red-300/60';
                      } else if (evaluationBar > 70) {
                        return 'bg-gradient-to-t from-white via-gray-200 to-gray-900';
                      } else if (evaluationBar < 30) {
                        return 'bg-gradient-to-t from-gray-600 via-gray-700 to-gray-900';
                      } else {
                        return 'bg-gradient-to-t from-gray-100 via-gray-400 to-gray-900';
                      }
                    })()
                  }`}
                  style={{ height: `${evaluationBar}%` }}
                />
                
                {/* Marqueur central */}
                <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-white/30 transform -translate-y-1/2"></div>
                
                {/* Affichage de l'évaluation */}
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className={`backdrop-blur-sm px-2 py-1 rounded-lg border transition-all duration-300 ${
                    (() => {
                      const evalInfo = getCurrentEvaluationInfo();
                      if (evalInfo?.type === 'mate' || evalInfo?.type === 'checkmate') {
                        return 'bg-red-900/90 border-red-500/70 shadow-lg shadow-red-500/30';
                      } else {
                        return 'bg-gray-800/80 border-gray-600/50';
                      }
                    })()
                  }`}>
                    <span className={`text-xs font-bold shadow-sm transition-colors duration-300 transform -rotate-90 ${
                      (() => {
                        const evalInfo = getCurrentEvaluationInfo();
                        if (evalInfo?.type === 'mate' || evalInfo?.type === 'checkmate') {
                          return 'text-red-200 font-extrabold';
                        } else {
                          return 'text-white';
                        }
                      })()
                    }`}>
                      {formatEvaluationDisplay()}
                    </span>
                  </div>
                </div>
              </div>
              
              {/* Labels */}
              <div className="mt-3 flex flex-col items-center gap-2 text-xs text-gray-400 font-medium">
                <div className="flex items-center gap-1">
                  <div className="w-2 h-2 bg-gray-200 rounded-sm"></div>
                  <span>Blancs</span>
                </div>
                <div className="flex items-center gap-1">
                  <div className="w-2 h-2 bg-gray-800 rounded-sm"></div>
                  <span>Noirs</span>
                </div>
              </div>
            </div>

            {/* Échiquier */}
            <div className="max-w-2xl w-full">
              <div className={`bg-white/5 backdrop-blur-xl p-6 rounded-3xl shadow-2xl border border-white/10 relative transition-all duration-1000 ${
                checkmateGlow ? 'shadow-red-500/30 shadow-2xl border-red-400/50 scale-[1.02]' : ''
              }`}>
                <div className={`rounded-2xl overflow-hidden shadow-inner transition-all duration-1000 ${
                  checkmateGlow ? 'shadow-red-500/20' : ''
                }`}>
                  <Chessboard
                    position={gamePosition.fen()}
                    onSquareClick={onSquareClick}
                    customSquareStyles={customSquareStyles}
                    boardOrientation={isFlipped ? 'black' : 'white'}
                    areArrowsAllowed={false}
                    arePiecesDraggable={false}
                    animationDuration={200}
                    boardWidth={600}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Contrôles de navigation premium */}
        <div className="mt-6 flex justify-center items-center gap-4">
          <div className="flex items-center gap-3 bg-white/5 backdrop-blur-xl rounded-2xl p-3 border border-white/10 shadow-xl">
            <button
              onClick={goToStart}
              disabled={currentMoveIndex === -1}
              className="group p-3 bg-white/10 text-white rounded-xl disabled:bg-white/5 disabled:text-gray-600 hover:bg-white/15 transition-all duration-300 shadow-lg hover:shadow-xl disabled:hover:shadow-lg hover:scale-110 disabled:hover:scale-100 backdrop-blur-xl border border-white/20 disabled:border-white/10 hover:border-white/30"
            >
              <SkipBack size={22} className="group-hover:scale-110 transition-transform duration-200" />
            </button>
            <button
              onClick={goToPrevious}
              disabled={currentMoveIndex === -1}
              className="group p-3 bg-white/10 text-white rounded-xl disabled:bg-white/5 disabled:text-gray-600 hover:bg-white/15 transition-all duration-300 shadow-lg hover:shadow-xl disabled:hover:shadow-lg hover:scale-110 disabled:hover:scale-100 backdrop-blur-xl border border-white/20 disabled:border-white/10 hover:border-white/30"
            >
              <ChevronLeft size={22} className="group-hover:scale-110 transition-transform duration-200" />
            </button>
            <button
              onClick={() => setIsAutoPlay(!isAutoPlay)}
              disabled={moveHistory.length === 0}
              className="group p-4 bg-gradient-to-br from-emerald-500/80 to-green-600/80 text-white rounded-xl disabled:bg-white/5 disabled:text-gray-600 hover:from-emerald-400/90 hover:to-green-500/90 transition-all duration-300 shadow-lg hover:shadow-xl disabled:hover:shadow-lg hover:scale-110 disabled:hover:scale-100 backdrop-blur-xl border border-emerald-400/30 disabled:border-white/10 shadow-emerald-500/20"
            >
              {isAutoPlay ? 
                <Pause size={24} className="group-hover:scale-110 transition-transform duration-200" /> : 
                <Play size={24} className="group-hover:scale-110 transition-transform duration-200" />
              }
            </button>
            <button
              onClick={goToNext}
              disabled={currentMoveIndex >= moveHistory.length - 1}
              className="group p-3 bg-white/10 text-white rounded-xl disabled:bg-white/5 disabled:text-gray-600 hover:bg-white/15 transition-all duration-300 shadow-lg hover:shadow-xl disabled:hover:shadow-lg hover:scale-110 disabled:hover:scale-100 backdrop-blur-xl border border-white/20 disabled:border-white/10 hover:border-white/30"
            >
              <ChevronRight size={22} className="group-hover:scale-110 transition-transform duration-200" />
            </button>
            <button
              onClick={goToEnd}
              disabled={currentMoveIndex >= moveHistory.length - 1}
              className="group p-3 bg-white/10 text-white rounded-xl disabled:bg-white/5 disabled:text-gray-600 hover:bg-white/15 transition-all duration-300 shadow-lg hover:shadow-xl disabled:hover:shadow-lg hover:scale-110 disabled:hover:scale-100 backdrop-blur-xl border border-white/20 disabled:border-white/10 hover:border-white/30"
            >
              <SkipForward size={22} className="group-hover:scale-110 transition-transform duration-200" />
            </button>
          </div>
        </div>

        {/* Informations sur la position avec style premium */}
        <div className="mt-6 p-4 bg-white/5 backdrop-blur-xl rounded-2xl shadow-xl border border-white/10">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-lg flex items-center justify-center text-white font-bold text-sm">
                  {currentMoveIndex + 1}
                </div>
                <span className="text-gray-300 font-medium">
                  / {moveHistory.length}
                </span>
              </div>
              {currentMoveIndex >= 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-gray-400 text-sm">Dernier coup:</span>
                  <span className="text-emerald-400 font-mono font-bold bg-white/10 px-2 py-1 rounded-lg backdrop-blur-xl border border-white/20">
                    {moveHistory[currentMoveIndex]?.san}
                  </span>
                </div>
              )}
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-white/20">
            <div className="text-xs text-gray-400 leading-relaxed">
              <span className="text-gray-400">Raccourcis:</span> 
              <span className="text-blue-400 font-medium"> ← → </span>(navigation) | 
              <span className="text-purple-400 font-medium"> Home/End </span>(début/fin) | 
              <span className="text-green-400 font-medium"> Espace </span>(play/pause) | 
              <span className="text-orange-400 font-medium"> F </span>(retourner) | 
              <span className="text-yellow-400 font-medium"> Sons: </span>
              {soundEnabled ? <span className="text-green-400">🔊 ON</span> : <span className="text-red-400">🔇 OFF</span>}
              <span className="text-gray-400"> (double-clic pour réinitialiser)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Panel de droite - Historique spectaculaire */}
      <div className="w-80 bg-white/5 backdrop-blur-xl border-l border-white/10 flex flex-col shadow-2xl relative overflow-hidden z-10">
        {/* Header avec effet de brillance */}
        <div className="p-6 border-b border-white/10 bg-white/5 backdrop-blur-xl relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent translate-x-[-100%] animate-pulse"></div>
          <div className="flex items-center justify-between relative z-10">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-gradient-to-br from-purple-500 to-indigo-600 rounded-lg flex items-center justify-center shadow-lg">
                <span className="text-white text-sm animate-pulse">📋</span>
              </div>
              <h2 className="text-lg font-bold bg-gradient-to-r from-white via-purple-200 to-indigo-300 bg-clip-text text-transparent">
                Historique des coups
              </h2>
            </div>
            {moveHistory.length > 0 && (
              <div className="text-xs bg-gradient-to-r from-purple-500/20 to-indigo-500/20 px-3 py-1 rounded-full border border-purple-500/30">
                <span className="text-purple-300 font-medium">{moveHistory.length} coups</span>
              </div>
            )}
          </div>
        </div>
        
        {/* Container principal avec masquage élégant */}
        <div className="flex-1 relative overflow-hidden">
          {/* Gradient de masquage supérieur */}
          <div className="absolute top-0 left-0 right-0 h-8 bg-gradient-to-b from-black/20 to-transparent z-20 pointer-events-none"></div>
          
          {/* Gradient de masquage inférieur */}
          <div className="absolute bottom-0 left-0 right-0 h-8 bg-gradient-to-t from-black/20 to-transparent z-20 pointer-events-none"></div>
          
          {/* Contenu scrollable avec navigation cachée */}
          <div 
            ref={historyContainerRef}
            className="h-full overflow-y-auto px-4 py-6 space-y-3 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] hover:[&::-webkit-scrollbar]:block hover:[&::-webkit-scrollbar]:w-2 hover:[&::-webkit-scrollbar-thumb]:bg-purple-500/50 hover:[&::-webkit-scrollbar-thumb]:rounded-full transition-all duration-300"
          >
            {moveHistory.length === 0 ? (
              <div className="text-center py-16 relative">
                <div className="absolute inset-0 bg-gradient-to-br from-purple-500/5 to-indigo-500/5 rounded-3xl"></div>
                <div className="relative z-10">
                  <div className="w-20 h-20 bg-gradient-to-br from-gray-700 to-gray-800 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-2xl transform hover:scale-110 transition-transform duration-500">
                    <span className="text-4xl animate-bounce">♟️</span>
                  </div>
                  <p className="text-gray-300 font-bold text-lg mb-2">Aucun coup joué</p>
                  <p className="text-gray-500 text-sm">Chargez un PGN pour voir l'historique spectaculaire</p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {moveHistory.map((move, index) => {
                  const isActive = index === currentMoveIndex;
                  const isRecent = index >= currentMoveIndex - 2 && index <= currentMoveIndex + 2;
                  
                  return (
                    <div
                      key={index}
                      data-move-index={index}
                      onClick={() => goToMove(index)}
                      className={`group relative cursor-pointer transition-all duration-500 transform ${
                        isActive 
                          ? 'scale-105 z-10' 
                          : isRecent 
                            ? 'scale-100 hover:scale-102' 
                            : 'scale-95 opacity-60 hover:scale-100 hover:opacity-100'
                      }`}
                    >
                      {/* Effet de lueur pour le coup actuel */}
                      {isActive && (
                        <div className="absolute inset-0 bg-gradient-to-r from-emerald-400/20 via-green-400/30 to-emerald-400/20 rounded-2xl blur-xl animate-pulse"></div>
                      )}
                      
                      {/* Card principale avec effet checkmate */}
                      <div className={`relative p-4 rounded-2xl border backdrop-blur-sm transition-all duration-500 ${
                        move.san.includes('#') 
                          ? 'bg-gradient-to-br from-red-500/40 to-orange-500/30 border-red-400/60 shadow-2xl shadow-red-500/30 animate-pulse'
                          : isActive 
                            ? 'bg-gradient-to-br from-emerald-500/30 to-green-500/20 border-emerald-400/60 shadow-2xl shadow-emerald-500/25' 
                            : 'bg-gradient-to-br from-gray-700/40 to-gray-800/60 border-gray-600/30 hover:border-purple-500/40 hover:shadow-xl hover:shadow-purple-500/10'
                      }`}>
                        
                        {/* Effet de brillance animé */}
                        <div className={`absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent rounded-2xl transition-transform duration-1000 ${
                          isActive ? 'translate-x-0 opacity-100' : '-translate-x-full opacity-0 group-hover:translate-x-full group-hover:opacity-100'
                        }`}></div>
                        
                        <div className="relative z-10 flex items-center justify-between">
                          <div className="flex items-center gap-4">
                            {/* Numéro du coup avec animation */}
                            <div className={`relative w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold transition-all duration-300 ${
                              isActive 
                                ? 'bg-gradient-to-br from-emerald-400 to-green-500 text-white shadow-lg' 
                                : 'bg-gradient-to-br from-gray-600 to-gray-700 text-gray-200 group-hover:from-purple-500 group-hover:to-indigo-600'
                            }`}>
                              {isActive && (
                                <div className="absolute inset-0 bg-gradient-to-br from-emerald-400 to-green-500 rounded-xl animate-ping opacity-30"></div>
                              )}
                              <span className="relative z-10">{move.moveNumber}</span>
                            </div>
                            
                            {/* Notation du coup */}
                            <div className="flex flex-col">
                              <span className={`font-mono font-bold text-lg transition-colors duration-300 ${
                                isActive ? 'text-emerald-300' : 'text-white group-hover:text-purple-300'
                              }`}>
                                {move.isWhite ? `${move.moveNumber}.` : `${move.moveNumber}...`} 
                                <span className="ml-1">{move.san}</span>
                              </span>
                              
                              {/* Indicateurs visuels pour types de coups */}
                              <div className="flex items-center gap-2 mt-1">
                                {move.san.includes('#') && (
                                  <span className="text-red-500 text-xs font-bold bg-red-500/30 px-2 py-0.5 rounded-md border border-red-400/50 animate-pulse shadow-lg shadow-red-500/25">
                                    👑 MAT
                                  </span>
                                )}
                                {move.san.includes('x') && !move.san.includes('#') && (
                                  <span className="text-red-400 text-xs font-bold bg-red-500/20 px-2 py-0.5 rounded-md">⚔️ CAPTURE</span>
                                )}
                                {move.san.includes('+') && !move.san.includes('#') && (
                                  <span className="text-yellow-400 text-xs font-bold bg-yellow-500/20 px-2 py-0.5 rounded-md">⚠️ ÉCHEC</span>
                                )}
                                {(move.san === 'O-O' || move.san === 'O-O-O') && (
                                  <span className="text-blue-400 text-xs font-bold bg-blue-500/20 px-2 py-0.5 rounded-md">🏰 ROQUE</span>
                                )}
                              </div>
                            </div>
                          </div>
                          
                          {/* Flèche de mouvement stylisée */}
                          <div className={`flex flex-col items-end transition-all duration-300 ${
                            isActive ? 'text-emerald-300' : 'text-gray-400 group-hover:text-purple-400'
                          }`}>
                            <div className="text-xs font-bold bg-gray-800/60 px-2 py-1 rounded-lg border border-gray-600/50">
                              {move.from}→{move.to}
                            </div>
                            {isActive && (
                              <div className="text-xs text-emerald-400 mt-1 animate-pulse">
                                ● EN COURS
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          
          {/* Indicateur de scroll discret */}
          {moveHistory.length > 8 && (
            <div className="absolute right-2 top-1/2 transform -translate-y-1/2 z-30">
              <div className="w-1 h-20 bg-gradient-to-b from-purple-500/30 via-purple-400/50 to-purple-500/30 rounded-full"></div>
            </div>
          )}
        </div>

        {/* Informations sur la partie premium */}
        <div className="p-6 border-t border-white/10 bg-white/5 backdrop-blur-xl">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg flex items-center justify-center">
                <span className="text-white text-sm">🔧</span>
              </div>
              <span className="font-bold text-white">Position FEN</span>
            </div>
            <div className="bg-white/5 backdrop-blur-sm p-4 rounded-xl border border-white/10">
              <div className="font-mono text-xs break-all text-gray-300 leading-relaxed selection:bg-emerald-500/30">
                {gamePosition.fen()}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChessAnalysisBoard;
