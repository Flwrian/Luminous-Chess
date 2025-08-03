'use client';

import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { Chessboard } from 'react-chessboard';
import type { Square } from 'react-chessboard/dist/chessboard/types';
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

interface PgnMetadata {
  Event?: string;
  Site?: string;
  Date?: string;
  Round?: string;
  White?: string;
  Black?: string;
  WhiteElo?: string;
  BlackElo?: string;
  Result?: string;
  ECO?: string;
  Opening?: string;
  TimeControl?: string;
  Termination?: string;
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
  
  // État pour les commentaires d'analyse
  const [commentaryData, setCommentaryData] = useState<{[key: string]: {category: string, text: string}}>({});
  
  // État pour l'affichage avec icônes de pièces
  const [usePieceIcons, setUsePieceIcons] = useState(false);
  
  // État pour le nombre maximum de variantes à afficher
  const [maxVariants, setMaxVariants] = useState(3);
  
  // État pour les flèches des variantes sur l'échiquier
  const [variantArrows, setVariantArrows] = useState<Array<[Square, Square, string]>>([]);
  
  // État pour les annotations de score sur l'échiquier
  const [variantScoreAnnotations, setVariantScoreAnnotations] = useState<Array<{
    square: Square;
    score: string;
    color: string;
  }>>([]);
  
  // État pour les variantes - stockage par position FEN
  const [variantsData, setVariantsData] = useState<{[key: string]: Array<{
    moves: string[];
    evaluation: number;
    evaluationType: string;
    depth: number;
    isMainLine: boolean;
  }>}>({});
  
  // Variantes pour la position actuelle
  const [currentVariants, setCurrentVariants] = useState<Array<{
    moves: string[];
    evaluation: number;
    evaluationType: string;
    depth: number;
    isMainLine: boolean;
  }>>([]);
  
  // État pour la prévisualisation des variantes
  const [previewVariant, setPreviewVariant] = useState<{
    moves: string[];
    position: Chess | null;
    index: number;
  } | null>(null);
  
  // État pour les métadonnées PGN
  const [pgnMetadata, setPgnMetadata] = useState<PgnMetadata>({});
  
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
  const createRealisticSound = useCallback((type: 'move' | 'capture' | 'check' | 'castle' | 'checkmate' | 'promote') => {
    if (!soundEnabled) return;
    
    try {
      // Chemins vers vos fichiers audio locaux
      const soundUrls = {
        'move': '/sounds/move-self.mp3',
        'capture': '/sounds/capture.mp3', 
        'check': '/sounds/move-check.mp3',
        'castle': '/sounds/castle.mp3',
        'checkmate': '/sounds/move-check.mp3', // Utiliser move-check pour checkmate
        'promote': '/sounds/promote.mp3'
      };
      
      // Créer et jouer l'audio
      const audio = new Audio(soundUrls[type]);
      audio.volume = 0.4; // Volume légèrement augmenté pour les vrais sons
      audio.play().catch(error => {
        console.warn('Erreur lecture audio:', error);
      });
      
    } catch (error) {
      console.warn('Erreur audio:', error);
    }
  }, [soundEnabled]);

  // Sons pour différentes actions
  const playMoveSound = () => createRealisticSound('move');
  const playCaptureSound = () => createRealisticSound('capture');
  const playCheckSound = () => createRealisticSound('check');
  const playCastleSound = () => createRealisticSound('castle');
  const playCheckmateSound = () => createRealisticSound('checkmate');
  const playPromotionSound = () => createRealisticSound('promote');
  const playNavigationSound = () => createRealisticSound('move'); // Son léger pour navigation
  const playStartEndSound = () => createRealisticSound('move');

  // Fonction pour évaluer une position avec votre API locale
  const evaluatePosition = useCallback(async (fenBefore: string, fenAfter: string, movePlayedUci?: string) => {
    // Créer une clé de cache basée sur la position finale
    const cacheKey = fenAfter;
    
    // Éviter les évaluations en double
    if (evaluationData[cacheKey] !== undefined) {
      return evaluationData[cacheKey];
    }

    // Éviter les appels multiples simultanés pour la même position
    const requestCacheKey = `evaluating_${cacheKey}`;
    if ((window as any)[requestCacheKey]) {
      return (window as any)[requestCacheKey];
    }

    try {
      setIsEvaluating(true);
      
      // Préparer le body de la requête POST
      const requestBody = {
        fen_before: fenBefore,
        fen_after: fenAfter,
        move_played: movePlayedUci || null
      };
      
      // Mettre en cache la promesse pour éviter les appels multiples
      const evaluationPromise = fetch(`http://127.0.0.1:5000/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(requestBody)
      });
      
      (window as any)[requestCacheKey] = evaluationPromise;
      const response = await evaluationPromise;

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
            // Mat en 1 = 100%, mat en 2 = 98%, mat en 3 = 96%, etc.
            evaluation = Math.max(95, 100 - (mateInX - 1) * 1);
          } else {
            // Mat pour les noirs en X coups (valeur négative)
            // Plus le mat est proche, plus l'évaluation est proche de 0
            const absMateInX = Math.abs(mateInX);
            evaluation = Math.min(5, (absMateInX - 1) * 1);
          }
          
        } else if (data.variations && data.variations.length > 0 && data.variations[0].score) {
          // Pas de score principal mais score dans la première variation
          const firstVariation = data.variations[0];
          if (firstVariation.score.type === 'cp') {
            const centipawns = firstVariation.score.value;
            evaluation = Math.max(0, Math.min(100, 50 + (centipawns / 100) * 10));
          } else if (firstVariation.score.type === 'mate') {
            const mateInX = firstVariation.score.value;
            if (mateInX > 0) {
              evaluation = Math.max(95, 100 - (mateInX - 1) * 1);
            } else {
              const absMateInX = Math.abs(mateInX);
              evaluation = Math.min(5, (absMateInX - 1) * 1);
            }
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
        setEvaluationData(prev => ({ ...prev, [fenAfter]: evaluation }));
        
        // Toujours mettre à jour la barre d'évaluation avec la nouvelle évaluation
        setEvaluationBar(evaluation);
        
        // Sauvegarder les informations d'évaluation pour l'affichage
        let evalInfo = { type: 'cp', value: 0 };
        if (data.score?.type === 'mate') {
          evalInfo = { type: 'mate', value: data.score.value };
        } else if (data.score?.type === 'cp') {
          evalInfo = { type: 'cp', value: data.score.value };
        } else if (data.variations && data.variations.length > 0 && data.variations[0].score) {
          // Utiliser le score de la première variation si pas de score principal
          const firstVariation = data.variations[0];
          evalInfo = { type: firstVariation.score.type, value: firstVariation.score.value };
        } else if (data.isCheckmate) {
          evalInfo = { type: 'checkmate', value: data.bestMove ? 1 : -1 };
        } else if (data.isDraw || data.isStalemate) {
          evalInfo = { type: 'draw', value: 0 };
        }
        setEvaluationInfo(prev => ({ ...prev, [fenAfter]: evalInfo }));
        
        // Traiter les commentaires si disponibles
        if (data.commentary && data.commentary.category && data.commentary.text) {
          setCommentaryData(prev => ({ 
            ...prev, 
            [fenAfter]: {
              category: data.commentary.category,
              text: data.commentary.text
            }
          }));
        }
        
        // Traiter les variantes si disponibles
        if (data.variations && Array.isArray(data.variations)) {
          const variants = data.variations.map((variation: any, index: number) => ({
            moves: variation.moves || [],
            evaluation: variation.score?.value || 0,
            evaluationType: variation.score?.type || 'cp', // 'cp' pour centipawns, 'mate' pour mat
            depth: variation.depth || 0,
            isMainLine: index === 0
          }));
          
          // Stocker les variantes pour cette position FEN
          setVariantsData(prev => ({ ...prev, [fenAfter]: variants }));
          
          // Mettre à jour les variantes actuelles si c'est la position courante
          const currentFen = gamePosition.fen();
          if (fenAfter === currentFen) {
            setCurrentVariants(variants);
          }
        } else if (data.bestMove) {
          // Si pas de variantes mais un meilleur coup, créer une variante simple
          const simpleVariant = [{
            moves: [data.bestMove],
            evaluation: data.score?.value || 0,
            evaluationType: data.score?.type || 'cp', // 'cp' pour centipawns, 'mate' pour mat
            depth: data.depth || 0,
            isMainLine: true
          }];
          
          // Stocker la variante simple pour cette position FEN
          setVariantsData(prev => ({ ...prev, [fenAfter]: simpleVariant }));
          
          // Mettre à jour les variantes actuelles si c'est la position courante
          const currentFen = gamePosition.fen();
          if (fenAfter === currentFen) {
            setCurrentVariants(simpleVariant);
          }
        } else {
          // Aucune variante disponible
          setVariantsData(prev => ({ ...prev, [fenAfter]: [] }));
          
          // Mettre à jour les variantes actuelles si c'est la position courante
          const currentFen = gamePosition.fen();
          if (fenAfter === currentFen) {
            setCurrentVariants([]);
          }
        }
        
        return evaluation;
      } else {
        console.warn('Erreur API locale:', response.status);
        // Fallback: évaluation basique basée sur le matériel
        return evaluateBasicMaterial(fenAfter);
      }
    } catch (error) {
      console.warn('Erreur d\'évaluation:', error);
      // Fallback: évaluation basique
      return evaluateBasicMaterial(fenAfter);
    } finally {
      setIsEvaluating(false);
      // Nettoyer le cache de la promesse
      delete (window as any)[requestCacheKey];
    }
  }, []);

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
      console.log('Setting evaluation bar from cache:', cachedEval); // Debug temporaire
      setEvaluationBar(cachedEval);
    } else {
      // Debounce l'évaluation pour éviter les appels multiples
      const timeoutId = setTimeout(() => {
        // Pour l'évaluation, nous avons besoin de la position précédente
        let fenBefore = new Chess().fen(); // Position initiale par défaut
        let movePlayedUci: string | undefined;
        
        if (currentMoveIndex >= 0 && moveHistory[currentMoveIndex]) {
          // Calculer la position avant le coup actuel
          const tempGame = new Chess();
          for (let i = 0; i < currentMoveIndex; i++) {
            const move = moveHistory[i];
            tempGame.move({ from: move.from, to: move.to, promotion: move.promotion });
          }
          fenBefore = tempGame.fen();
          
          // Le coup joué en UCI
          const currentMove = moveHistory[currentMoveIndex];
          movePlayedUci = currentMove.from + currentMove.to + (currentMove.promotion || '');
        }
        
        evaluatePosition(fenBefore, currentFen, movePlayedUci).then(evaluation => {
          console.log('Setting evaluation bar from API:', evaluation); // Debug temporaire
          // Ne pas écraser si l'évaluation a déjà été mise à jour par evaluatePosition
          setEvaluationBar(prev => {
            console.log('Previous eval bar value:', prev); // Debug temporaire
            return evaluation;
          });
        });
      }, 100);
      
      return () => clearTimeout(timeoutId);
    }
    
    // Mettre à jour les variantes pour la position actuelle
    const cachedVariants = variantsData[currentFen];
    if (cachedVariants !== undefined) {
      setCurrentVariants(cachedVariants);
    } else {
      // Si pas de variantes en cache, vider l'affichage
      setCurrentVariants([]);
    }
  }, [gamePosition.fen(), variantsData, currentMoveIndex, moveHistory]); // Ajouter les dépendances nécessaires

  // Obtenir les informations d'évaluation pour la position actuelle
  const getCurrentEvaluationInfo = () => {
    const currentFen = gamePosition.fen();
    return evaluationInfo[currentFen];
  };

  // Obtenir les commentaires pour la position actuelle
  const getCurrentCommentary = () => {
    const currentFen = gamePosition.fen();
    return commentaryData[currentFen];
  };

  // Obtenir la couleur et l'icône basées sur la catégorie du commentaire
  const getCommentaryStyle = (category: string) => {
    const styles = {
      'Meilleur Coup': {
        bgColor: 'bg-emerald-500/20',
        borderColor: 'border-emerald-400/50',
        textColor: 'text-emerald-200',
        icon: '🏆',
        shadowColor: 'shadow-emerald-500/20'
      },
      'Bon Coup': {
        bgColor: 'bg-green-500/20',
        borderColor: 'border-green-400/50',
        textColor: 'text-green-200',
        icon: '✅',
        shadowColor: 'shadow-green-500/20'
      },
      'Imprécision': {
        bgColor: 'bg-yellow-500/20',
        borderColor: 'border-yellow-400/50',
        textColor: 'text-yellow-200',
        icon: '⚠️',
        shadowColor: 'shadow-yellow-500/20'
      },
      'Erreur': {
        bgColor: 'bg-orange-500/20',
        borderColor: 'border-orange-400/50',
        textColor: 'text-orange-200',
        icon: '❌',
        shadowColor: 'shadow-orange-500/20'
      },
      'Blunder': {
        bgColor: 'bg-red-500/20',
        borderColor: 'border-red-400/50',
        textColor: 'text-red-200',
        icon: '💥',
        shadowColor: 'shadow-red-500/20'
      },
      'Brilliant': {
        bgColor: 'bg-purple-500/20',
        borderColor: 'border-purple-400/50',
        textColor: 'text-purple-200',
        icon: '💎',
        shadowColor: 'shadow-purple-500/20'
      },
      'Excellent': {
        bgColor: 'bg-blue-500/20',
        borderColor: 'border-blue-400/50',
        textColor: 'text-blue-200',
        icon: '⭐',
        shadowColor: 'shadow-blue-500/20'
      }
    };

    // Retourner le style par défaut si la catégorie n'est pas trouvée
    return styles[category as keyof typeof styles] || {
      bgColor: 'bg-gray-500/20',
      borderColor: 'border-gray-400/50',
      textColor: 'text-gray-200',
      icon: '💭',
      shadowColor: 'shadow-gray-500/20'
    };
  };

  // Formater l'affichage de l'évaluation (optimisé avec useMemo)
  const formatEvaluationDisplay = useMemo(() => {
    const evalInfo = getCurrentEvaluationInfo();
    
    if (!evalInfo) {
      // Affichage par défaut basé sur la barre d'évaluation
      const scoreValue = (evaluationBar - 50) / 10;
      const score = scoreValue.toFixed(1);
      return scoreValue > 0 ? '+' + score : score;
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
        return evalInfo.value > 0 ? '#1' : '#-1';
      case 'draw':
        return '0.0';
      case 'cp':
        const centipawns = evalInfo.value;
        const score = (centipawns / 100).toFixed(1);
        return centipawns > 0 ? '+' + score : score;
      default:
        // Fallback
        const fallbackScoreValue = (evaluationBar - 50) / 10;
        const fallbackScore = fallbackScoreValue.toFixed(1);
        return fallbackScoreValue > 0 ? '+' + fallbackScore : fallbackScore;
    }
  }, [evaluationBar, evaluationInfo, gamePosition.fen()]);

  // Extraire les métadonnées du PGN
  const extractPgnMetadata = useCallback((pgnText: string): PgnMetadata => {
    const metadata: PgnMetadata = {};
    const lines = pgnText.split('\n');
    
    for (const line of lines) {
      const trimmedLine = line.trim();
      if (trimmedLine.startsWith('[') && trimmedLine.endsWith(']')) {
        const match = trimmedLine.match(/^\[(\w+)\s+"([^"]*)"\]$/);
        if (match) {
          const [, key, value] = match;
          (metadata as any)[key] = value;
        }
      }
    }
    
    return metadata;
  }, []);

  // Nettoyer le PGN des annotations non supportées
  const cleanPgnText = useCallback((pgnText: string): string => {
    // Séparer les métadonnées des coups
    const lines = pgnText.split('\n');
    const metadataLines: string[] = [];
    const moveLines: string[] = [];
    
    let inMetadata = true;
    
    for (const line of lines) {
      const trimmedLine = line.trim();
      
      if (trimmedLine.startsWith('[') && trimmedLine.endsWith(']')) {
        metadataLines.push(line);
      } else if (trimmedLine === '') {
        if (inMetadata) {
          metadataLines.push(line);
          inMetadata = false;
        } else {
          moveLines.push(line);
        }
      } else {
        inMetadata = false;
        moveLines.push(line);
      }
    }
    
    // Nettoyer les coups des annotations
    let cleanMoves = moveLines.join('\n');
    
    // Supprimer les commentaires entre accolades (ex: { [%clk 0:01:00] })
    cleanMoves = cleanMoves.replace(/\s*\{[^}]*\}/g, '');
    
    // Supprimer les annotations NAG (ex: $1, $2, etc.)
    cleanMoves = cleanMoves.replace(/\s*\$\d+/g, '');
    
    // Supprimer les variations entre parenthèses
    cleanMoves = cleanMoves.replace(/\s*\([^)]*\)/g, '');
    
    // Nettoyer les espaces multiples
    cleanMoves = cleanMoves.replace(/\s+/g, ' ').trim();
    
    // Reconstruire le PGN propre
    return metadataLines.join('\n') + '\n\n' + cleanMoves;
  }, []);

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
      // Extraire les métadonnées avant de nettoyer
      const metadata = extractPgnMetadata(pgn);
      setPgnMetadata(metadata);
      
      // Nettoyer le PGN des annotations non supportées
      const cleanedPgn = cleanPgnText(pgn);
      
      const newGame = new Chess();
      newGame.loadPgn(cleanedPgn);
      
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
      
      // Réinitialiser les variantes et évaluations quand on charge une nouvelle partie
      setVariantsData({});
      setCurrentVariants([]);
      setEvaluationData({});
      setEvaluationInfo({});
      setCommentaryData({});
      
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
  }, [createGameTree, extractPgnMetadata, cleanPgnText]);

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
        } else if (move.san.includes('=') || move.promotion) {
          // Promotion
          playPromotionSound();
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

  // Optimiser l'auto-scroll avec useMemo
  const scrollToCurrentMove = useMemo(() => {
    return () => {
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
    };
  }, [currentMoveIndex]);

  // Effect pour déclencher l'auto-scroll quand le coup change (avec debounce)
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      scrollToCurrentMove();
    }, 150); // Délai légèrement augmenté pour réduire les appels
    
    return () => clearTimeout(timeoutId);
  }, [scrollToCurrentMove]);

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
        } else if (nextMove?.san.includes('=') || nextMove?.promotion) {
          playPromotionSound();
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

  // Prévisualiser une variante
  const previewVariantMoves = useCallback((moves: string[], variantIndex: number) => {
    try {
      // Créer une nouvelle position à partir de la position actuelle
      const previewPosition = new Chess(gamePosition.fen());
      
      // Jouer les coups de la variante
      for (let i = 0; i < Math.min(moves.length, 4); i++) { // Limiter à 4 coups pour la prévisualisation
        const move = moves[i];
        try {
          previewPosition.move(move);
        } catch (error) {
          console.warn('Erreur lors de la prévisualisation du coup:', move, error);
          break;
        }
      }
      
      setPreviewVariant({
        moves,
        position: previewPosition,
        index: variantIndex
      });
    } catch (error) {
      console.warn('Erreur lors de la prévisualisation de la variante:', error);
      setPreviewVariant(null);
    }
  }, [gamePosition]);

  // Arrêter la prévisualisation
  const stopPreview = useCallback(() => {
    setPreviewVariant(null);
  }, []);

  // Formater l'évaluation d'une variante
  const formatVariantEvaluation = useCallback((variant: {
    evaluation: number;
    evaluationType: string;
  }) => {
    if (variant.evaluationType === 'mate') {
      // Score de mat
      return variant.evaluation > 0 ? `#${variant.evaluation}` : `#${variant.evaluation}`;
    } else {
      // Score en centipawns
      const score = (variant.evaluation / 100).toFixed(1);
      return variant.evaluation > 0 ? `+${score}` : score;
    }
  }, []);

  // Convertir la notation SAN en notation avec icônes
  const formatMoveWithIcons = useCallback((san: string) => {
    if (!usePieceIcons) return san;
    
    // Icônes Unicode des pièces d'échecs
    const pieceIcons: { [key: string]: string } = {
      'K': '♔', // Roi blanc
      'Q': '♕', // Dame blanche  
      'R': '♖', // Tour blanche
      'B': '♗', // Fou blanc
      'N': '♘', // Cavalier blanc
      // Pour les pions, on ne met pas d'icône car ils n'ont pas de lettre dans la notation
    };
    
    // Remplacer les lettres par les icônes
    let formattedMove = san;
    
    // Gestion des cas spéciaux d'abord
    if (formattedMove === 'O-O') {
      return '♔-♖'; // Roque petit
    } else if (formattedMove === 'O-O-O') {
      return '♔-♖-♖'; // Roque grand
    }
    
    // Remplacer chaque pièce par son icône
    Object.entries(pieceIcons).forEach(([letter, icon]) => {
      // Remplacer la lettre en début de coup (ex: "Nf3" -> "♘f3")
      formattedMove = formattedMove.replace(new RegExp(`^${letter}`, 'g'), icon);
      // Remplacer aussi dans les cas d'ambiguïté (ex: "Nbd2" -> "♘bd2", "R1e2" -> "♖1e2")
      formattedMove = formattedMove.replace(new RegExp(`^${letter}([a-h1-8])`, 'g'), `${icon}$1`);
    });
    
    return formattedMove;
  }, [usePieceIcons]);

  // Générer les flèches et annotations pour les variantes avec couleurs basées sur la force
  const generateVariantArrows = useCallback(() => {
    if (currentVariants.length === 0) {
      setVariantArrows([]);
      setVariantScoreAnnotations([]);
      return;
    }

    const arrows: Array<[Square, Square, string]> = [];
    const annotations: Array<{
      square: Square;
      score: string;
      color: string;
    }> = [];

    currentVariants.forEach((variant, index) => {
      if (variant.moves.length > 0 && index < maxVariants) { // Utiliser maxVariants au lieu de 5
        const firstMove = variant.moves[0];
        
        try {
          // Créer une position temporaire pour analyser le coup
          const tempGame = new Chess(gamePosition.fen());
          const move = tempGame.move(firstMove);
          
          if (move) {
            // Déterminer la couleur basée sur l'évaluation et la position dans les variantes
            let arrowColor = '#6b7280'; // Gris par défaut
            let scoreColor = '#ffffff'; // Blanc par défaut pour le texte
            
            if (variant.evaluationType === 'mate') {
              // Mat = couleur très intense
              arrowColor = index === 0 ? '#10b981' : '#22c55e'; // Vert intense pour mat
              scoreColor = index === 0 ? '#10b981' : '#22c55e';
            } else if (variant.evaluationType === 'cp') {
              const absEval = Math.abs(variant.evaluation);
              
              if (index === 0) {
                // Ligne principale - nuances de vert selon la force
                if (absEval >= 300) {
                  arrowColor = '#10b981'; // Vert intense pour avantage décisif
                  scoreColor = '#10b981';
                } else if (absEval >= 150) {
                  arrowColor = '#22c55e'; // Vert vif pour avantage clair  
                  scoreColor = '#22c55e';
                } else if (absEval >= 50) {
                  arrowColor = '#4ade80'; // Vert moyen pour petit avantage
                  scoreColor = '#4ade80';
                } else {
                  arrowColor = '#84cc16'; // Vert lime pour position équilibrée
                  scoreColor = '#84cc16';
                }
              } else {
                // Autres variantes - couleurs distinctes avec intensité basée sur l'évaluation
                const baseColors = ['#3b82f6', '#8b5cf6', '#ec4899', '#f97316']; // Bleu, violet, rose, orange
                const baseColor = baseColors[index - 1] || '#6b7280';
                
                // Ajuster l'intensité selon l'évaluation
                if (absEval >= 200) {
                  arrowColor = baseColor; // Couleur pleine pour forte évaluation
                  scoreColor = baseColor;
                } else if (absEval >= 100) {
                  arrowColor = baseColor + 'dd'; // Légèrement transparente
                  scoreColor = baseColor;
                } else {
                  arrowColor = baseColor + 'bb'; // Plus transparente pour faible évaluation
                  scoreColor = baseColor + 'cc';
                }
              }
            }

            arrows.push([move.from as Square, move.to as Square, arrowColor]);
            
            // Créer l'annotation de score pour la case de destination
            const scoreText = formatVariantEvaluation(variant);
            annotations.push({
              square: move.to as Square,
              score: scoreText,
              color: scoreColor
            });
          }
        } catch (error) {
          console.warn('Erreur lors de l\'analyse du coup pour flèche:', firstMove, error);
        }
      }
    });

    setVariantArrows(arrows);
    setVariantScoreAnnotations(annotations);
  }, [currentVariants, gamePosition, formatVariantEvaluation, maxVariants]);

  // Mettre à jour les flèches quand les variantes changent
  useEffect(() => {
    generateVariantArrows();
  }, [generateVariantArrows]);

  // Exporter le PGN avec métadonnées
  const exportPGN = () => {
    let pgnContent = '';
    
    // Ajouter les métadonnées si disponibles
    if (Object.keys(pgnMetadata).length > 0) {
      const metadataOrder = [
        'Event', 'Site', 'Date', 'Round', 'White', 'Black', 
        'WhiteElo', 'BlackElo', 'Result', 'ECO', 'Opening', 
        'TimeControl', 'Termination'
      ];
      
      metadataOrder.forEach(key => {
        if (pgnMetadata[key as keyof PgnMetadata]) {
          pgnContent += `[${key} "${pgnMetadata[key as keyof PgnMetadata]}"]\n`;
        }
      });
      
      // Ajouter d'autres métadonnées non standard
      Object.keys(pgnMetadata).forEach(key => {
        if (!metadataOrder.includes(key)) {
          pgnContent += `[${key} "${pgnMetadata[key as keyof PgnMetadata]}"]\n`;
        }
      });
      
      pgnContent += '\n';
    }
    
    // Ajouter les coups
    pgnContent += game.pgn();
    
    const blob = new Blob([pgnContent], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    
    // Nom de fichier basé sur les métadonnées si disponibles
    let filename = 'partie.pgn';
    if (pgnMetadata.White && pgnMetadata.Black) {
      const date = pgnMetadata.Date ? pgnMetadata.Date.replace(/\./g, '-') : '';
      filename = `${pgnMetadata.White}_vs_${pgnMetadata.Black}${date ? '_' + date : ''}.pgn`;
    } else if (pgnMetadata.Event) {
      filename = `${pgnMetadata.Event.replace(/[^a-zA-Z0-9]/g, '_')}.pgn`;
    }
    
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Styles customisés pour l'échiquier
  const customSquareStyles = useMemo(() => {
    const styles: { [square: string]: React.CSSProperties } = {};
    
    // Surbrillance de la case sélectionnée
    if (selectedSquare) {
      styles[selectedSquare] = { 
        backgroundColor: 'rgba(34, 197, 94, 0.8)',
        boxShadow: '0 0 20px rgba(34, 197, 94, 0.6), inset 0 0 20px rgba(34, 197, 94, 0.3)',
        border: '2px solid rgba(34, 197, 94, 0.9)'
      };
    }
    
    // Surbrillance du dernier coup joué (comme chess.com)
    if (currentMoveIndex >= 0 && moveHistory[currentMoveIndex]) {
      const lastMove = moveHistory[currentMoveIndex];
      
      // Case de départ (couleur plus foncée)
      styles[lastMove.from] = {
        backgroundColor: 'rgba(255, 255, 102, 0.6)', // Jaune doré transparent
        boxShadow: 'inset 0 0 15px rgba(255, 255, 102, 0.4)',
        border: '2px solid rgba(255, 255, 102, 0.8)'
      };
      
      // Case d'arrivée (couleur plus claire)
      styles[lastMove.to] = {
        backgroundColor: 'rgba(255, 255, 102, 0.8)', // Jaune doré plus intense
        boxShadow: 'inset 0 0 20px rgba(255, 255, 102, 0.6)',
        border: '2px solid rgba(255, 255, 102, 1)'
      };
      
      // Si on a une case sélectionnée qui coïncide avec le dernier coup, 
      // la sélection prend la priorité
      if (selectedSquare && (selectedSquare === lastMove.from || selectedSquare === lastMove.to)) {
        styles[selectedSquare] = { 
          backgroundColor: 'rgba(34, 197, 94, 0.8)',
          boxShadow: '0 0 20px rgba(34, 197, 94, 0.6), inset 0 0 20px rgba(34, 197, 94, 0.3)',
          border: '2px solid rgba(34, 197, 94, 0.9)'
        };
      }
    }
    
    return styles;
  }, [selectedSquare, currentMoveIndex, moveHistory]);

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
      
      {/* Effets de lumière animés - Optimisés */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-emerald-500/5 rounded-full blur-3xl animate-pulse will-change-transform"></div>
      <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-blue-500/5 rounded-full blur-3xl animate-pulse will-change-transform" style={{animationDelay: '2s'}}></div>
      <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-purple-500/3 rounded-full blur-3xl animate-pulse will-change-transform" style={{animationDelay: '4s'}}></div>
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
            <div>
              <h1 className="text-2xl font-bold bg-gradient-to-r from-white via-emerald-200 to-blue-200 bg-clip-text text-transparent">
                Chess Analyzer
              </h1>
              {/* Informations de la partie si disponibles */}
              {(pgnMetadata.White || pgnMetadata.Black) && (
                <div className="flex items-center gap-3 mt-1 text-sm">
                  {pgnMetadata.White && (
                    <div className="flex items-center gap-1.5">
                      <div className="w-3 h-3 rounded-sm bg-gray-200 shadow-sm"></div>
                      <span className="text-gray-300 font-medium">
                        {pgnMetadata.White}
                        {pgnMetadata.WhiteElo && <span className="text-gray-400 ml-1">({pgnMetadata.WhiteElo})</span>}
                      </span>
                    </div>
                  )}
                  {pgnMetadata.White && pgnMetadata.Black && (
                    <span className="text-gray-500 font-bold">vs</span>
                  )}
                  {pgnMetadata.Black && (
                    <div className="flex items-center gap-1.5">
                      <div className="w-3 h-3 rounded-sm bg-gray-800 shadow-sm"></div>
                      <span className="text-gray-300 font-medium">
                        {pgnMetadata.Black}
                        {pgnMetadata.BlackElo && <span className="text-gray-400 ml-1">({pgnMetadata.BlackElo})</span>}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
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
              onClick={() => setUsePieceIcons(!usePieceIcons)}
              className={`group flex items-center gap-2 px-4 py-2.5 rounded-xl transition-all duration-300 shadow-lg hover:shadow-xl hover:scale-105 backdrop-blur-xl border ${
                usePieceIcons 
                  ? 'bg-gradient-to-r from-purple-500/80 to-indigo-500/80 hover:from-purple-400/90 hover:to-indigo-400/90 text-white border-purple-400/30 shadow-purple-500/20' 
                  : 'bg-white/10 hover:bg-white/15 text-gray-300 hover:text-white border-white/20 hover:border-white/30'
              }`}
              title={usePieceIcons ? 'Notation classique' : 'Icônes de pièces'}
            >
              <span className="text-lg group-hover:scale-110 transition-transform duration-200">
                {usePieceIcons ? '♘' : 'N'}
              </span>
              <span className="font-medium">{usePieceIcons ? 'Icônes' : 'Lettres'}</span>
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
                    onClick={() => {
                      setShowPgnModal(false);
                      setPgnInput('');
                    }}
                    className="px-6 py-3 bg-white/10 text-white rounded-xl hover:bg-white/15 transition-all duration-300 font-medium shadow-lg hover:shadow-xl hover:scale-[1.02] backdrop-blur-xl border border-white/20 hover:border-white/30"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Échiquier avec barre d'évaluation et variantes */}
        <div className="flex-1 flex items-center justify-center relative">
          {/* Barre d'évaluation verticale - positionnée à gauche */}
          <div className="absolute left-80 top-1/2 transform -translate-y-1/2 flex flex-col items-center z-10">
            <div className="mb-3">
              <div className="flex items-center gap-2">
                {/* <div className="w-7 h-7 bg-gradient-to-br from-yellow-500/90 to-orange-600/90 rounded-xl flex items-center justify-center backdrop-blur-xl shadow-lg shadow-yellow-500/30 border border-yellow-400/20">
                  <span className="text-white text-sm">⚖️</span>
                </div> */}
                {/* <span className="text-sm font-bold bg-gradient-to-r from-white to-gray-300 bg-clip-text text-transparent">Évaluation</span> */}
              </div>
            </div>
            
            {/* Labels supérieurs */}
            <div className="mb-3 flex flex-col items-center gap-1 text-xs text-gray-300 font-medium">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-sm shadow-lg bg-gray-800"></div>
                <span className="text-white font-semibold">Noirs</span>
              </div>
            </div>
            
            {/* Barre verticale améliorée */}
            <div className="relative w-10 h-130 bg-gradient-to-b from-gray-900/80 via-gray-700/60 to-gray-900/80 rounded-3xl overflow-hidden shadow-2xl border-2 border-white/20 backdrop-blur-xl">
              {/* Effet de reflet interne */}
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent"></div>
              
              {/* Barre de progression */}
              <div 
                className={`absolute left-0 w-full transition-all duration-700 ease-out shadow-2xl ${
                  (() => {
                    const evalInfo = getCurrentEvaluationInfo();
                    const isWhiteAdvantage = evaluationBar > 50;
                    
                    if (evalInfo?.type === 'mate') {
                      // Mat en X - couleur plus intense avec animation
                      return evalInfo.value > 0 
                        ? 'bg-gradient-to-t from-emerald-400 via-green-300 to-emerald-500 shadow-green-400/60 animate-pulse'
                        : 'bg-gradient-to-t from-red-400 via-red-300 to-red-500 shadow-red-400/60 animate-pulse';
                    } else if (evalInfo?.type === 'checkmate') {
                      // Mat immédiat - couleur très intense
                      return evalInfo.value === 'white'
                        ? 'bg-gradient-to-t from-emerald-300 via-green-200 to-white shadow-green-300/80 animate-pulse'
                        : 'bg-gradient-to-t from-red-300 via-red-200 to-red-100 shadow-red-300/80 animate-pulse';
                    } else if (isWhiteAdvantage) {
                      // Avantage blanc - nuances de blanc/vert
                      const intensity = (evaluationBar - 50) / 50;
                      return intensity > 0.4 
                        ? 'bg-gradient-to-t from-emerald-200 via-green-100 to-white shadow-emerald-300/40'
                        : 'bg-gradient-to-t from-gray-200 via-gray-100 to-white shadow-gray-300/30';
                    } else {
                      // Avantage noir - nuances de gris/noir
                      const intensity = (50 - evaluationBar) / 50;
                      return intensity > 0.4
                        ? 'bg-gradient-to-t from-gray-800 via-gray-700 to-gray-600 shadow-gray-700/40'
                        : 'bg-gradient-to-t from-gray-700 via-gray-600 to-gray-500 shadow-gray-600/30';
                    }
                  })()
                }`}
                style={{ 
                  height: `${(() => {
                    const evalInfo = getCurrentEvaluationInfo();
                    // Si c'est mat, remplir complètement la barre
                    if (evalInfo?.type === 'mate' || evalInfo?.type === 'checkmate') {
                      return evalInfo.value > 0 || evalInfo.value === 'white' ? 100 : 0;
                    }
                    return evaluationBar;
                  })()}%`,
                  bottom: '0'
                }}
              />
              
              {/* Marqueurs de graduation */}
              {[25, 50, 75].map((mark) => (
                <div 
                  key={mark}
                  className="absolute left-0 right-0 h-px bg-white/20"
                  style={{ top: `${mark}%` }}
                />
              ))}
              
              {/* Marqueur central plus visible */}
              <div className="absolute top-1/2 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-white/50 to-transparent transform -translate-y-1/2 shadow-lg"></div>
              
              {/* Affichage de l'évaluation avec meilleur design */}
              <div className="absolute inset-0 flex items-center justify-center">
                <div className={`backdrop-blur-lg px-3 py-2 rounded-xl border-2 transition-all duration-300 shadow-xl ${
                  (() => {
                    const evalInfo = getCurrentEvaluationInfo();
                    if (evalInfo?.type === 'mate' || evalInfo?.type === 'checkmate') {
                      return 'bg-red-900/95 border-red-400/80 shadow-red-500/50';
                    } else {
                      return 'bg-gray-900/95 border-white/30 shadow-black/50';
                    }
                  })()
                }`}>
                  <span className={`text-sm font-bold transition-colors duration-300 ${
                    (() => {
                      const evalInfo = getCurrentEvaluationInfo();
                      if (evalInfo?.type === 'mate' || evalInfo?.type === 'checkmate') {
                        return 'text-red-100 font-extrabold text-shadow';
                      } else {
                        return 'text-white drop-shadow-lg';
                      }
                    })()
                  }`}>
                    {isEvaluating ? (
                      <div className="w-3 h-3 bg-blue-400 rounded-full animate-pulse"></div>
                    ) : (
                      formatEvaluationDisplay
                    )}
                  </span>
                </div>
              </div>
              
              {/* Effet de brillance animé */}
              <div className="absolute inset-0 bg-gradient-to-t from-transparent via-white/3 to-transparent animate-pulse opacity-50"></div>
            </div>
            
            {/* Labels inférieurs */}
            <div className="mt-3 flex flex-col items-center gap-1 text-xs text-gray-300 font-medium">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-sm shadow-lg bg-gray-200"></div>
                <span className="text-white font-semibold">Blancs</span>
              </div>
            </div>
          </div>

          {/* Container central avec échiquier centré */}
          <div className="flex items-center justify-center relative max-w-full">
            {/* Échiquier - parfaitement centré */}
            <div className="max-w-2xl w-full">
              <div className={`bg-white/5 backdrop-blur-xl p-6 rounded-3xl shadow-2xl border border-white/10 relative transition-all duration-1000 ${
                checkmateGlow ? 'shadow-red-500/30 shadow-2xl border-red-400/50 scale-[1.02]' : ''
              }`}>
                <div className={`rounded-2xl overflow-hidden shadow-inner transition-all duration-1000 relative ${
                  checkmateGlow ? 'shadow-red-500/20' : ''
                }`}>
                  <Chessboard
                    position={gamePosition.fen()}
                    onSquareClick={onSquareClick}
                    customSquareStyles={customSquareStyles}
                    boardOrientation={isFlipped ? 'black' : 'white'}
                    areArrowsAllowed={true}
                    customArrows={variantArrows}
                    arePiecesDraggable={false}
                    animationDuration={200}
                    boardWidth={600}
                  />
                  
                  {/* Overlay pour les annotations de score */}
                  {variantScoreAnnotations.length > 0 && (
                    <div className="absolute inset-0 pointer-events-none">
                      {variantScoreAnnotations.map((annotation, index) => {
                        // Calculer la position de la case
                        const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
                        const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];
                        
                        const file = annotation.square[0];
                        const rank = annotation.square[1];
                        
                        const fileIndex = files.indexOf(file);
                        const rankIndex = ranks.indexOf(rank);
                        
                        if (fileIndex === -1 || rankIndex === -1) return null;
                        
                        // Ajuster pour l'orientation de l'échiquier
                        const adjustedFileIndex = isFlipped ? 7 - fileIndex : fileIndex;
                        const adjustedRankIndex = isFlipped ? 7 - rankIndex : rankIndex;
                        
                        const left = (adjustedFileIndex / 8) * 100;
                        const top = (adjustedRankIndex / 8) * 100;
                        
                        return (
                          <div
                            key={`${annotation.square}-${index}`}
                            className="absolute"
                            style={{
                              left: `${left}%`,
                              top: `${top}%`,
                              width: '12.5%',
                              height: '12.5%',
                            }}
                          >
                            <div 
                              className="absolute top-1 right-1 text-xs font-bold px-1.5 py-0.5 rounded-md shadow-lg border backdrop-blur-sm animate-pulse"
                              style={{
                                color: annotation.color,
                                backgroundColor: 'rgba(0, 0, 0, 0.9)',
                                borderColor: annotation.color + '80',
                                textShadow: '0 1px 2px rgba(0, 0, 0, 0.9)',
                                boxShadow: `0 2px 8px ${annotation.color}40`
                              }}
                            >
                              {annotation.score}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Panel des variantes - positionné absolument à droite */}
            <div className="absolute left-175 top-0 w-80 flex flex-col">
              <div className="bg-white/5 backdrop-blur-xl rounded-2xl shadow-2xl border border-white/10 h-[600px] overflow-hidden">
                {/* Header des variantes */}
                <div className="p-4 border-b border-white/10 bg-white/5 backdrop-blur-xl">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg flex items-center justify-center shadow-lg">
                        <span className="text-white text-sm">🧠</span>
                      </div>
                      <div>
                        <h3 className="text-lg font-bold bg-gradient-to-r from-white via-indigo-200 to-purple-300 bg-clip-text text-transparent">
                          Variantes
                        </h3>
                        <p className="text-xs text-gray-400">Coups anticipés par l'ordinateur</p>
                      </div>
                    </div>
                  </div>
                  
                  {/* Contrôle du nombre de variantes */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-gray-300">
                        Nombre de variantes: {maxVariants}
                      </label>
                      <span className="text-xs text-gray-400 bg-white/10 px-2 py-1 rounded-md">
                        Max: 4
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        type="range"
                        min="1"
                        max="4"
                        value={maxVariants}
                        onChange={(e) => setMaxVariants(parseInt(e.target.value))}
                        className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer slider"
                        style={{
                          background: `linear-gradient(to right, rgb(99 102 241) 0%, rgb(99 102 241) ${((maxVariants-1)/3)*100}%, rgba(255,255,255,0.1) ${((maxVariants-1)/3)*100}%, rgba(255,255,255,0.1) 100%)`
                        }}
                      />
                      <style jsx>{`
                        .slider::-webkit-slider-thumb {
                          appearance: none;
                          width: 20px;
                          height: 20px;
                          border-radius: 50%;
                          background: linear-gradient(135deg, rgb(99 102 241), rgb(139 92 246));
                          cursor: pointer;
                          border: 2px solid rgba(255, 255, 255, 0.2);
                          box-shadow: 0 2px 6px rgba(99, 102, 241, 0.3);
                          transition: all 0.2s ease;
                        }
                        .slider::-webkit-slider-thumb:hover {
                          transform: scale(1.1);
                          box-shadow: 0 4px 12px rgba(99, 102, 241, 0.5);
                        }
                        .slider::-moz-range-thumb {
                          width: 20px;
                          height: 20px;
                          border-radius: 50%;
                          background: linear-gradient(135deg, rgb(99 102 241), rgb(139 92 246));
                          cursor: pointer;
                          border: 2px solid rgba(255, 255, 255, 0.2);
                          box-shadow: 0 2px 6px rgba(99, 102, 241, 0.3);
                        }
                      `}</style>
                    </div>
                  </div>
                </div>

                {/* Contenu des variantes */}
                <div className="p-4 space-y-3 h-full overflow-y-auto">
                  {/* Section commentaires */}
                  {(() => {
                    const commentary = getCurrentCommentary();
                    if (!commentary) return null;
                    
                    const style = getCommentaryStyle(commentary.category);
                    
                    return (
                      <div className={`${style.bgColor} border ${style.borderColor} rounded-xl p-4 mb-4 backdrop-blur-sm shadow-lg ${style.shadowColor} transition-all duration-300 hover:scale-[1.01]`}>
                        <div className="flex items-center gap-3 mb-3">
                          <div className={`w-8 h-8 ${style.bgColor} border ${style.borderColor} rounded-lg flex items-center justify-center shadow-lg ${style.shadowColor}`}>
                            <span className="text-lg">{style.icon}</span>
                          </div>
                          <div className="flex flex-col">
                            <span className={`${style.textColor} font-bold text-sm uppercase tracking-wide`}>
                              {commentary.category}
                            </span>
                            <div className="w-8 h-0.5 bg-gradient-to-r from-current to-transparent opacity-60 mt-1"></div>
                          </div>
                        </div>
                        <p className={`${style.textColor} text-sm leading-relaxed font-medium`}>
                          {commentary.text}
                        </p>
                      </div>
                    );
                  })()}
                  
                  {isEvaluating ? (
                    <div className="flex items-center justify-center h-32">
                      <div className="flex items-center gap-3">
                        <div className="w-6 h-6 bg-blue-400 rounded-full animate-pulse"></div>
                        <span className="text-gray-300 font-medium">Analyse en cours...</span>
                      </div>
                    </div>
                  ) : currentVariants.length > 0 ? (
                    currentVariants.slice(0, maxVariants).map((variant, index) => (
                      <div 
                        key={index}
                        className={`p-3 rounded-xl border transition-all duration-300 hover:scale-[1.02] cursor-pointer relative ${
                          variant.isMainLine 
                            ? 'bg-gradient-to-r from-emerald-500/20 to-green-500/10 border-emerald-400/40 shadow-lg shadow-emerald-500/20' 
                            : 'bg-white/5 border-white/20 hover:border-white/30'
                        }`}
                        onMouseEnter={() => previewVariantMoves(variant.moves, index)}
                        onMouseLeave={stopPreview}
                        onClick={() => {
                          if (previewVariant?.index === index) {
                            stopPreview();
                          } else {
                            previewVariantMoves(variant.moves, index);
                          }
                        }}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-2">
                            <span className={`text-xs font-bold px-2 py-1 rounded-md ${
                              variant.isMainLine 
                                ? 'bg-emerald-500/30 text-emerald-300 border border-emerald-400/50' 
                                : 'bg-white/10 text-gray-300 border border-white/20'
                            }`}>
                              {variant.isMainLine ? 'Principale' : `Var. ${index + 1}`}
                            </span>
                            {variant.depth > 0 && (
                              <span className="text-xs text-gray-400">
                                Prof. {variant.depth}
                              </span>
                            )}
                          </div>
                          <span className={`text-sm font-bold ${
                            variant.evaluation > 0 ? 'text-emerald-400' : 
                            variant.evaluation < 0 ? 'text-red-400' : 'text-gray-300'
                          }`}>
                            {formatVariantEvaluation(variant)}
                          </span>
                        </div>
                        <div className="space-y-1">
                          {variant.moves.slice(0, 6).map((move, moveIndex) => (
                            <span 
                              key={moveIndex}
                              className={`inline-block mr-2 mb-1 px-2 py-1 rounded-lg text-sm font-mono transition-colors duration-200 ${
                                variant.isMainLine 
                                  ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30' 
                                  : 'bg-white/10 text-white hover:bg-white/15'
                              }`}
                            >
                              {moveIndex % 2 === 0 ? `${Math.floor(moveIndex / 2) + 1}.` : ''} {formatMoveWithIcons(move)}
                            </span>
                          ))}
                          {variant.moves.length > 6 && (
                            <span className="text-gray-400 text-xs">
                              +{variant.moves.length - 6} coups...
                            </span>
                          )}
                        </div>
                        
                        {/* Indicateur de prévisualisation */}
                        {previewVariant?.index === index && (
                          <div className="absolute top-2 right-2 w-3 h-3 bg-blue-400 rounded-full animate-pulse shadow-lg shadow-blue-400/50"></div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="flex items-center justify-center h-32">
                      <div className="text-center">
                        <div className="w-16 h-16 bg-gradient-to-br from-gray-600 to-gray-700 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-lg">
                          <span className="text-2xl">🤖</span>
                        </div>
                        <p className="text-gray-300 font-medium">Aucune variante</p>
                        <p className="text-xs text-gray-500 mt-1">Analysez une position pour voir les variantes</p>
                      </div>
                    </div>
                  )}
                  
                  {/* Indicateur de variantes supplémentaires */}
                  {currentVariants.length > maxVariants && (
                    <div className="mt-3 p-3 bg-white/5 rounded-xl border border-white/10">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-400">
                          +{currentVariants.length - maxVariants} variante(s) masquée(s)
                        </span>
                        <button
                          onClick={() => setMaxVariants(Math.min(5, currentVariants.length))}
                          className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors duration-200 font-medium"
                        >
                          Tout afficher
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Bulle de prévisualisation d'échiquier */}
              {previewVariant?.position && (
                <div className="absolute top-0 left-[-420px] z-50 pointer-events-none">
                  <div className="bg-black/90 backdrop-blur-xl rounded-2xl shadow-2xl border border-white/20 p-4 animate-in fade-in zoom-in-95 duration-300">
                    {/* Header de la bulle */}
                    <div className="mb-3 text-center">
                      <h4 className="text-white font-bold text-sm mb-1">
                        Prévisualisation - {currentVariants[previewVariant.index]?.isMainLine ? 'Variante Principale' : `Variante ${previewVariant.index + 1}`}
                      </h4>
                      <div className="flex items-center justify-center gap-2 text-xs text-gray-300">
                        <span>Éval:</span>
                        <span className={`font-bold ${
                          currentVariants[previewVariant.index]?.evaluation > 0 ? 'text-emerald-400' : 
                          currentVariants[previewVariant.index]?.evaluation < 0 ? 'text-red-400' : 'text-gray-300'
                        }`}>
                          {formatVariantEvaluation(currentVariants[previewVariant.index])}
                        </span>
                      </div>
                    </div>
                    
                    {/* Mini échiquier */}
                    <div className="rounded-xl overflow-hidden shadow-inner border border-white/10">
                      <Chessboard
                        position={previewVariant.position.fen()}
                        boardOrientation={isFlipped ? 'black' : 'white'}
                        areArrowsAllowed={false}
                        arePiecesDraggable={false}
                        boardWidth={280}
                        customSquareStyles={{}}
                      />
                    </div>
                    
                    {/* Séquence de coups */}
                    <div className="mt-3 p-2 bg-white/10 rounded-lg">
                      <div className="text-xs text-gray-300 mb-1">Coups:</div>
                      <div className="flex flex-wrap gap-1">
                        {previewVariant.moves.slice(0, 4).map((move, moveIndex) => (
                          <span 
                            key={moveIndex}
                            className="text-xs font-mono bg-white/20 text-white px-2 py-1 rounded"
                          >
                            {moveIndex % 2 === 0 ? `${Math.floor(moveIndex / 2) + 1}.` : ''} {formatMoveWithIcons(move)}
                          </span>
                        ))}
                        {previewVariant.moves.length > 4 && (
                          <span className="text-xs text-gray-400">...</span>
                        )}
                      </div>
                    </div>
                    
                    {/* Flèche pointant vers la variante */}
                    <div className="absolute top-4 right-[-8px] w-0 h-0 border-t-8 border-b-8 border-l-8 border-transparent border-l-white/20"></div>
                  </div>
                </div>
              )}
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
                    {formatMoveWithIcons(moveHistory[currentMoveIndex]?.san)}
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
                                <span className="ml-1">{formatMoveWithIcons(move.san)}</span>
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
            {/* Métadonnées de la partie */}
            {Object.keys(pgnMetadata).length > 100 && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-gradient-to-br from-purple-500 to-indigo-600 rounded-lg flex items-center justify-center">
                    <span className="text-white text-sm">🏆</span>
                  </div>
                  <span className="font-bold text-white">Informations de la partie</span>
                </div>
                
                <div className="bg-white/5 backdrop-blur-sm p-4 rounded-xl border border-white/10 space-y-3">
                  {/* Événement et site */}
                  {(pgnMetadata.Event || pgnMetadata.Site) && (
                    <div className="space-y-2">
                      {pgnMetadata.Event && (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-400 w-16">Événement:</span>
                          <span className="text-sm text-emerald-300 font-medium">{pgnMetadata.Event}</span>
                        </div>
                      )}
                      {pgnMetadata.Site && (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-400 w-16">Site:</span>
                          <span className="text-sm text-gray-300">{pgnMetadata.Site}</span>
                        </div>
                      )}
                    </div>
                  )}
                  
                  {/* Date et round */}
                  {(pgnMetadata.Date || pgnMetadata.Round) && (
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      {pgnMetadata.Date && (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-400 w-16">Date:</span>
                          <span className="text-sm text-gray-300">{pgnMetadata.Date}</span>
                        </div>
                      )}
                      {pgnMetadata.Round && (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-400 w-16">Ronde:</span>
                          <span className="text-sm text-gray-300">{pgnMetadata.Round}</span>
                        </div>
                      )}
                    </div>
                  )}
                  
                  {/* Résultat et ouverture */}
                  {(pgnMetadata.Result || pgnMetadata.ECO || pgnMetadata.Opening) && (
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      {pgnMetadata.Result && (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-400 w-16">Résultat:</span>
                          <span className={`text-sm font-bold ${
                            pgnMetadata.Result === '1-0' ? 'text-emerald-400' :
                            pgnMetadata.Result === '0-1' ? 'text-red-400' :
                            'text-yellow-400'
                          }`}>
                            {pgnMetadata.Result === '1-0' ? '1-0 (Blancs gagnent)' :
                             pgnMetadata.Result === '0-1' ? '0-1 (Noirs gagnent)' :
                             pgnMetadata.Result === '1/2-1/2' ? '1/2-1/2 (Nulle)' :
                             pgnMetadata.Result}
                          </span>
                        </div>
                      )}
                      {pgnMetadata.ECO && (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-400 w-16">ECO:</span>
                          <span className="text-sm text-blue-300 font-mono">{pgnMetadata.ECO}</span>
                        </div>
                      )}
                      {pgnMetadata.Opening && (
                        <div className="flex items-start gap-2">
                          <span className="text-xs text-gray-400 w-16 pt-0.5">Ouverture:</span>
                          <span className="text-sm text-purple-300 leading-relaxed">{pgnMetadata.Opening}</span>
                        </div>
                      )}
                    </div>
                  )}
                  
                  {/* Contrôle de temps et terminaison */}
                  {(pgnMetadata.TimeControl || pgnMetadata.Termination) && (
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      {pgnMetadata.TimeControl && (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-400 w-16">Temps:</span>
                          <span className="text-sm text-orange-300">{pgnMetadata.TimeControl}</span>
                        </div>
                      )}
                      {pgnMetadata.Termination && (
                        <div className="flex items-start gap-2">
                          <span className="text-xs text-gray-400 w-16 pt-0.5">Fin:</span>
                          <span className="text-sm text-gray-300 leading-relaxed">{pgnMetadata.Termination}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
            
            {/* Position FEN */}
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
