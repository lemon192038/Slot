import sys,json
from faster_whisper import WhisperModel
import subprocess,numpy as np
m=WhisperModel('small',device='cpu',compute_type='int8',cpu_threads=8)
U='/mnt/user-data/uploads/'
ids=['6fdd5f25-c242-437e-b31b-0cbd220a9a13','9640b1cf-9d0c-4465-a1a0-29705860e21f','cade0593-d704-40e5-a39e-367bafce8e1e','0c608424-aea8-4e7a-8402-f58995acd819']
for i,id in enumerate(ids,1):
  a=np.frombuffer(subprocess.run(['ffmpeg','-loglevel','error','-i',U+id+'/My Movie-360p30.mov','-ac','1','-ar','16000','-f','s16le','-'],capture_output=True).stdout,np.int16).astype(np.float32)/32768
  segs,_=m.transcribe(a,language='ja',vad_filter=True,beam_size=1,condition_on_previous_text=False)
  out=[{'s':round(s.start,1),'e':round(s.end,1),'t':s.text,'p':round(s.avg_logprob,2),'ns':round(s.no_speech_prob,2)} for s in segs]
  json.dump(out,open(f'au/v{i}_tr.json','w'),ensure_ascii=False); print('v',i,len(out),flush=True)
