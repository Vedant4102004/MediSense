import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Mic, MicOff, PlayCircle, FileText, Brain, Globe, Languages } from "lucide-react";
import { Card, CardContent } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { analyzeVoice, saveVoiceToDashboard, type VoiceAnalysisResult } from "../api/voice";

// TypeScript global window context definitions
declare global {
  interface Window {
    SpeechRecognition?: any;
    webkitSpeechRecognition?: any;
  }
}

// Language detection and multilingual support
const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский' },
  { code: 'zh', name: 'Chinese', nativeName: '中文' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'ko', name: 'Korean', nativeName: '한국어' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
];

export function VoiceAnalyzerPage() {
  const { t } = useTranslation();
  const [isCompatible, setIsCompatible] = useState<boolean>(true);
  const [isRecording, setIsRecording] = useState(false);
  const [hasRecording, setHasRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [transcript, setTranscript] = useState<string>("");
  const [analysisResult, setAnalysisResult] = useState<VoiceAnalysisResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [detectedLanguage, setDetectedLanguage] = useState<string>('en');
  const [selectedLanguage, setSelectedLanguage] = useState<string>("auto");
  const [savingToDashboard, setSavingToDashboard] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<any>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Web Speech API incompatibility fallback tracker check on mount lifecycle
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setIsCompatible(false);
      setRecordError("Your browser doesn't support the Web Speech API transcription runtime layer. Continuous real-time dictation is disabled. Please switch to Google Chrome or Apple Safari.");
    }
  }, []);

  const startRecording = async () => {
    setRecordError(null);
    setAnalysisError(null);
    setTranscript("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];
      mediaRecorder.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      mediaRecorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        setAudioBlob(blob);
      };
      mediaRecorder.start();
      setIsRecording(true);
      setAnalysisResult(null);

      // Initialize Web Speech Recognition with defensive wrappers
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        
        const langToUse = selectedLanguage === "auto" ? "" : selectedLanguage;
        recognition.lang = langToUse;
        
        if (selectedLanguage === "auto") {
          const languagesToTry = ["hi-IN", "es-ES", "fr-FR", "zh-CN", "ar-SA", "en-US"];
          let currentLangIndex = 0;
          
          const tryNextLanguage = () => {
            if (currentLangIndex < languagesToTry.length) {
              recognition.lang = languagesToTry[currentLangIndex];
              currentLangIndex++;
            }
          };
          
          tryNextLanguage();
          (recognition as any).tryNextLanguage = tryNextLanguage;
        } else {
          recognition.lang = selectedLanguage;
        }

        let fullTranscript = "";

        recognition.onresult = (event: any) => {
          let interimTranscript = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i];
            const transcriptText = result[0].transcript;
            const confidence = result[0].confidence;
            
            if (result.isFinal) {
              fullTranscript += transcriptText + " ";
              
              if (selectedLanguage === "auto" && confidence < 0.3) {
                const tryNext = (recognition as any).tryNextLanguage;
                if (tryNext) {
                  recognition.stop();
                  setTimeout(() => {
                    tryNext();
                    try { recognition.start(); } catch (e) {}
                  }, 100);
                  return;
                }
              }
            } else {
              interimTranscript += transcriptText;
            }
          }
          setTranscript(fullTranscript + interimTranscript);
        };

        recognition.onerror = (event: any) => {
          console.error("Speech recognition engine failure exception:", event.error);
          if (event.error === "no-speech" && selectedLanguage === "auto") {
            const tryNext = (recognition as any).tryNextLanguage;
            if (tryNext) {
              recognition.stop();
              setTimeout(() => {
                tryNext();
                try { recognition.start(); } catch (e) {}
              }, 100);
              return;
            }
          }
          if (event.error === "not-allowed") {
            setRecordError("Microphone hardware access blocked. Please adjust browser dynamic privacy settings.");
          }
        };

        recognition.onend = () => {
          if (isRecording) {
            try {
              recognition.start();
            } catch (err) {
              console.error("Failed to restart recognition:", err);
            }
          }
        };

        recognition.start();
        recognitionRef.current = recognition;
      }
    } catch (err) {
      console.error("Microphone access failed", err);
      setRecordError("Microphone access denied or unavailable. Please allow microphone access and try again.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current = null;
      setIsRecording(false);
      setHasRecording(true);
    }
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
  };

  const toggleRecording = () => {
    if (isRecording) stopRecording();
    else startRecording();
  };

  const handleAnalyze = async () => {
    if (!audioBlob && !transcript) {
      setAnalysisError("No recording or transcript available. Please record again.");
      return;
    }
    setAnalysisError(null);
    setAnalyzing(true);
    setAnalysisResult(null);
    try {
      const detectedLang = recognitionRef.current?.lang || "auto";
      const result = await analyzeVoice(audioBlob || new Blob(), detectedLang, transcript);
      setAnalysisResult(result);
      if (selectedLanguage === 'auto' && result.detectedLanguage) {
        setDetectedLanguage(result.detectedLanguage);
      }
    } catch (err) {
      console.error("Analysis failed", err);
      setAnalysisError("Analysis failed. Please check your connection and try again, or record again.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveToDashboard = async () => {
    if (!analysisResult) {
      setAnalysisError("No analysis result to save. Please analyze your voice first.");
      return;
    }
    setSavingToDashboard(true);
    setAnalysisError(null);
    try {
      const analysisId = `voice-${Date.now()}`;
      await saveVoiceToDashboard(analysisId);
      console.log("Voice analysis saved to dashboard");
    } catch (err) {
      console.error("Failed to save to dashboard:", err);
      setAnalysisError("Failed to save to dashboard. Please try again.");
    } finally {
      setSavingToDashboard(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-emerald-50 relative">
      <div className="absolute inset-0 opacity-5" style={{
        backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23047857' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v6h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
      }}></div>

      <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* Header */}
        <div className="text-center mb-12">
          <div className="inline-block bg-gradient-to-r from-blue-600 to-emerald-600 text-white px-6 py-2 rounded-full text-sm font-bold mb-6 shadow-lg">
            <Languages className="inline-block size-4 mr-2" />
            {t("voice.aiVoiceAnalysis")} - Multilingual
          </div>
          <h1 className="text-5xl font-bold text-slate-800 mb-4">{t("voice.voiceSymptomAnalyzer")}</h1>
          <p className="text-xl text-slate-600 mb-4">{t("voice.voiceSymptomDesc")}</p>
          <p className="text-sm font-medium text-slate-500">Supports 12+ languages with automatic browser detection</p>
        </div>

        {/* ⚠️ Dynamic Incompatibility Guard Banner */}
        {!isCompatible && (
          <div className="max-w-2xl mx-auto mb-8 p-4 bg-amber-50 border-l-4 border-amber-500 rounded-r-lg text-amber-800 flex items-start gap-3 shadow-md animate-fade-in">
            <span className="text-xl">⚠️</span>
            <div>
              <p className="font-bold text-base">Browser Incompatibility Notice</p>
              <p className="text-sm mt-0.5 font-medium text-amber-700">
                Your browser runtime environment lacks native support for the Web Speech API. Real-time transcription layouts will be locked, but raw audio analysis may still be submitted.
              </p>
            </div>
          </div>
        )}

        {/* Language Selector Card */}
        <Card className="border-2 border-blue-100 shadow-lg mb-8">
          <CardContent className="p-6">
            <div className="flex flex-col md:flex-row items-start md:items-center gap-4">
              <Globe className="size-5 text-blue-600 mt-1 md:mt-0" />
              <div className="flex-1 w-full">
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Select Language (Auto-detect available)
                </label>
                <div className="flex gap-2">
                  <select
                    value={selectedLanguage}
                    onChange={(e) => setSelectedLanguage(e.target.value)}
                    className="w-full md:w-auto px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    disabled={isRecording || !isCompatible}
                  >
                    <option value="auto">🌐 Auto-detect</option>
                    <option value="en-US">English (US)</option>
                    <option value="es-ES">Español</option>
                    <option value="fr-FR">Français</option>
                    <option value="hi-IN">हिन्दी (Hindi)</option>
                    <option value="zh-CN">中文 (Chinese)</option>
                    <option value="ar-SA">العربية (Arabic)</option>
                  </select>
                  {selectedLanguage === "auto" && isCompatible && (
                    <button
                      onClick={() => {
                        if (recognitionRef.current) {
                          const tryNext = (recognitionRef.current as any).tryNextLanguage;
                          if (tryNext) {
                            recognitionRef.current.stop();
                            setTimeout(() => {
                              tryNext();
                              recognitionRef.current?.start();
                            }, 100);
                          }
                        }
                      }}
                      disabled={!isRecording}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 text-sm font-medium transition-all"
                    >
                      Try Next Language
                    </button>
                  )}
                </div>
              </div>
              {selectedLanguage === "auto" && detectedLanguage !== 'en' && (
                <div className="text-sm bg-emerald-50 text-emerald-700 px-3 py-1 rounded-full font-medium">
                  Detected Matrix: {SUPPORTED_LANGUAGES.find(l => l.code === detectedLanguage)?.nativeName || detectedLanguage}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Recording Interface */}
        <Card className="border-2 border-emerald-100 shadow-2xl mb-12">
          <CardContent className="p-12">
            <div className="flex flex-col items-center">
              {/* Microphone Trigger Button */}
              <button
                onClick={toggleRecording}
                disabled={!isCompatible && !isRecording}
                className={`relative mb-8 transition-all duration-300 ${isRecording ? 'animate-pulse' : ''} ${!isCompatible && !isRecording ? 'opacity-40 cursor-not-allowed' : 'hover:scale-110'}`}
              >
                <div className={`absolute inset-0 rounded-full blur-2xl transition-all ${
                  isRecording ? 'bg-red-300 opacity-75 scale-125' : 'bg-gradient-to-r from-blue-300 to-emerald-300 opacity-50'
                }`}></div>
                <div className={`relative w-32 h-32 rounded-full flex items-center justify-center transition-all ${
                  isRecording ? 'bg-gradient-to-r from-red-500 to-rose-600' : 'bg-gradient-to-r from-blue-600 to-emerald-600'
                } shadow-2xl`}>
                  {isRecording ? <MicOff className="size-16 text-white" /> : <Mic className="size-16 text-white" />}
                </div>
              </button>

              {recordError && (
                <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm max-w-xl text-center font-medium shadow-sm">
                  {recordError}
                </div>
              )}

              {/* Status Output Box */}
              <div className="text-center mb-8 w-full">
                {isRecording ? (
                  <>
                    <p className="text-2xl font-bold text-red-600 mb-2">{t("voice.recording")}</p>
                    <p className="text-slate-600">{t("voice.clickToStop")}</p>
                    {transcript && isCompatible && (
                      <div className="mt-4 p-4 bg-emerald-50 rounded-lg border border-emerald-200 max-w-2xl mx-auto shadow-inner">
                        <p className="text-sm text-slate-700 font-medium mb-1">
                          Recorded ({recognitionRef.current?.lang || selectedLanguage || 'auto'}):
                        </p>
                        <p className="text-slate-600 text-sm italic">"{transcript}"</p>
                      </div>
                    )}
                  </>
                ) : hasRecording ? (
                  <>
                    <p className="text-2xl font-bold text-emerald-600 mb-2">{t("voice.recordingComplete")}</p>
                    <p className="text-slate-600">{t("voice.clickAnalyze")}</p>
                  </>
                ) : (
                  <>
                    <p className="text-2xl font-bold text-slate-800 mb-2">{t("voice.readyToRecord")}</p>
                    <p className="text-slate-600">{t("voice.clickAndDescribe")}</p>
                  </>
                )}
              </div>

              {/* Wave Animation Block */}
              {isRecording && (
                <div className="flex items-center gap-2 mb-8 h-12">
                  {[...Array(5)].map((_, i) => (
                    <div
                      key={i}
                      className="w-2 bg-gradient-to-t from-blue-600 to-emerald-600 rounded-full animate-pulse"
                      style={{
                        height: `${Math.random() * 40 + 20}px`,
                        animationDelay: `${i * 0.1}s`,
                      }}
                    />
                  ))}
                </div>
              )}

              {/* Functional Process Action Grid */}
              <div className="flex gap-4">
                {hasRecording && !isRecording && (
                  <>
                    <Button
                      variant="outline"
                      className="border-slate-300 text-slate-700 hover:bg-slate-50"
                      onClick={() => { setHasRecording(false); setAudioBlob(null); setAnalysisResult(null); setTranscript(""); }}
                    >
                      <PlayCircle className="size-5 mr-2" />
                      {t("voice.reset") || "Reset"}
                    </Button>
                    <Button
                      disabled={analyzing}
                      onClick={handleAnalyze}
                      className="bg-gradient-to-r from-blue-600 to-emerald-600 text-white font-semibold shadow-md px-6 py-2 rounded-lg transition-all"
                    >
                      <Brain className="size-5 mr-2" />
                      {analyzing ? "Analyzing..." : t("voice.analyzeSymptoms") || "Analyze Symptoms"}
                    </Button>
                  </>
                )}
              </div>

              {analysisError && (
                <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                  {analysisError}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Analysis Results Layout Board */}
        {analysisResult && (
          <Card className="border-2 border-blue-100 shadow-xl bg-gradient-to-br from-white to-sky-50">
            <CardContent className="p-8">
              <div className="flex flex-col md:flex-row items-start md:items-center gap-4 mb-8">
                <div className="bg-gradient-to-r from-blue-600 to-emerald-600 p-4 rounded-xl shadow-md">
                  <FileText className="size-8 text-white" />
                </div>
                <div>
                  <h2 className="text-3xl font-bold text-slate-800">{t("voice.analysisResults")}</h2>
                  <p className="text-slate-600">{t("voice.aiGeneratedInsights")}</p>
                </div>
                {analysisResult.detectedLanguage && (
                  <div className="ml-auto mt-2 md:mt-0">
                    <div className="flex items-center gap-2 bg-blue-50 px-3 py-2 rounded-lg border border-blue-100">
                      <Globe className="size-4 text-blue-600" />
                      <span className="text-sm font-medium text-blue-700">
                        {SUPPORTED_LANGUAGES.find(l => l.code === analysisResult.detectedLanguage)?.nativeName || analysisResult.detectedLanguage}
                      </span>
                      {analysisResult.confidence && (
                        <span className="text-xs text-blue-600 font-bold">
                          ({Math.round(analysisResult.confidence * 100)}% Match)
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Main Transcript Analytics Render Block */}
              {transcript && (
                <div className="mb-8 animate-fade-in">
                  <h3 className="text-xl font-bold text-slate-800 mb-4 flex items-center gap-2">
                    <FileText className="size-5 text-blue-600" />
                    Voice Transcript
                  </h3>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 shadow-inner">
                    <p className="text-slate-700 italic font-medium">"{transcript}"</p>
                  </div>
                </div>
              )}

              <div className="space-y-8">
                <div>
                  <h3 className="text-xl font-bold text-slate-800 mb-4">{t("voice.detectedSymptoms")}</h3>
                  <div className="flex flex-wrap gap-3">
                    {analysisResult.symptoms.map((symptom, index) => (
                      <span key={index} className="px-4 py-2 bg-blue-100 text-blue-700 rounded-full font-medium shadow-sm">{symptom}</span>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-xl font-bold text-slate-800 mb-4">{t("voice.possibleConditions")}</h3>
                  <div className="space-y-3">
                    {analysisResult.possibleConditions.map((condition, index) => (
                      <div key={index} className="flex items-center gap-3 p-4 bg-emerald-50 rounded-lg border border-emerald-200 shadow-sm">
                        <div className="w-2 h-2 bg-emerald-600 rounded-full"></div>
                        <span className="text-slate-700 font-medium">{condition}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-xl font-bold text-slate-800 mb-4">{t("voice.aiRecommendations")}</h3>
                  <div className="space-y-3">
                    {analysisResult.recommendations.map((rec, index) => (
                      <div key={index} className="flex items-start gap-3 p-4 bg-white rounded-lg border-2 border-blue-100 shadow-sm">
                        <div className="bg-gradient-to-r from-blue-600 to-emerald-600 text-white w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 font-bold">{index + 1}</div>
                        <span className="text-slate-700 mt-0.5">{rec}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-amber-50 border-2 border-amber-200 rounded-lg p-6 shadow-sm">
                  <p className="text-sm text-amber-800"><strong>Important Notice:</strong> {t("voice.disclaimer")}</p>
                </div>

                <div className="flex flex-wrap gap-4">
                  <Button 
                    className="bg-gradient-to-r from-blue-600 to-emerald-600 text-white font-semibold px-6 py-2 shadow-md rounded-lg transition-all"
                    onClick={handleSaveToDashboard}
                    disabled={savingToDashboard}
                  >
                    {savingToDashboard ? "Saving..." : t("voice.saveToDashboard")}
                  </Button>
                  <Button variant="outline" className="border-emerald-200 text-emerald-700 hover:bg-emerald-50 font-medium px-6 py-2 rounded-lg">
                    {t("voice.shareWithDoctor") || "Share with Doctor"}
                  </Button>
                  <Button 
                    variant="outline" 
                    className="border-slate-300 text-slate-700 hover:bg-slate-50 font-medium px-6 py-2 rounded-lg" 
                    onClick={() => { setAnalysisResult(null); setHasRecording(false); setAudioBlob(null); setTranscript(""); }}
                  >
                    {t("voice.newAnalysis")}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Educational Workflow Stepper */}
        <div className="mt-12 grid md:grid-cols-3 gap-6">
          {[
            { step: 1, title: "Record", desc: "Click the microphone and describe your symptoms naturally" },
            { step: 2, title: "Process", desc: "Our AI analyzes your voice and extracts key health information" },
            { step: 3, title: "Insights", desc: "Receive personalized health insights and recommendations" }
          ].map((item, index) => (
            <Card key={index} className="border border-emerald-100 hover:border-emerald-300 transition-all shadow-md">
              <CardContent className="p-6 text-center">
                <div className="bg-gradient-to-r from-blue-600 to-emerald-600 text-white w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4 font-bold text-xl shadow-sm">
                  {item.step}
                </div>
                <h3 className="font-bold text-slate-800 text-lg mb-2">{item.title}</h3>
                <p className="text-slate-600 text-sm">{item.desc}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
