package ru.skorostya.mini;
import android.app.*;
import android.content.*;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.location.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.util.*;
import org.json.JSONObject;
public class MiniService extends Service implements LocationListener {
 private static final String ORIGIN="https://appassets.androidplatform.net";
 private WindowManager wm;private WindowManager.LayoutParams lp;private LinearLayout root;private WebView web;
 private LocationManager gps;private int length,desiredHeight=180;private Location last;
 private final Handler h=new Handler(Looper.getMainLooper());private boolean running,windowAdded;
 private int dp(float n){return Math.round(n*getResources().getDisplayMetrics().density);}
 private String key(){return getResources().getConfiguration().orientation==Configuration.ORIENTATION_LANDSCAPE?"landscape":"portrait";}
 private void savePosition(){if(lp!=null)getSharedPreferences("overlay",MODE_PRIVATE).edit().putInt(key()+"X",lp.x).putInt(key()+"Y",lp.y).apply();}
 private void restorePosition(){if(lp==null)return;android.content.SharedPreferences p=getSharedPreferences("overlay",MODE_PRIVATE);lp.x=p.getInt(key()+"X",dp(6));lp.y=p.getInt(key()+"Y",dp(60));}
 private void updateBounds(){if(!windowAdded||lp==null||web==null)return;int sw=getResources().getDisplayMetrics().widthPixels,sh=getResources().getDisplayMetrics().heightPixels;lp.width=Math.min(dp(680),Math.max(dp(160),sw-dp(12)));int px=Math.max(dp(80),Math.min(dp(desiredHeight),sh-dp(82)));web.getLayoutParams().height=px;web.requestLayout();lp.height=px+dp(34);lp.x=Math.max(0,Math.min(lp.x,sw-lp.width));lp.y=Math.max(0,Math.min(lp.y,sh-lp.height));wm.updateViewLayout(root,lp);}
 @Override public void onConfigurationChanged(Configuration c){super.onConfigurationChanged(c);h.post(()->{restorePosition();updateBounds();});}
 private final Runnable tick=new Runnable(){public void run(){if(!running)return;if(last==null||SystemClock.elapsedRealtimeNanos()-last.getElapsedRealtimeNanos()>15000000000L)send("window.miniError?.(2)");h.postDelayed(this,1000);}};
 @Override public IBinder onBind(Intent i){return null;}
 @Override public int onStartCommand(Intent intent,int flags,int id){
  if(intent!=null&&"stop".equals(intent.getAction())){stopSelf();return START_NOT_STICKY;}
  if(intent==null||!Settings.canDrawOverlays(this)||checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)!=android.content.pm.PackageManager.PERMISSION_GRANTED){stopSelf();return START_NOT_STICKY;}
  length=intent.getIntExtra("length",0);if(length<=0){stopSelf();return START_NOT_STICKY;}
  NotificationManager nm=getSystemService(NotificationManager.class);nm.createNotificationChannel(new NotificationChannel("mini","Скоростя MINI",NotificationManager.IMPORTANCE_LOW));
  PendingIntent open=PendingIntent.getActivity(this,1,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  PendingIntent stop=PendingIntent.getService(this,2,new Intent(this,MiniService.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  startForeground(1,new Notification.Builder(this,"mini").setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle("Скоростя MINI — GPS").setContentText("Автономная справочная панель").setContentIntent(open).addAction(new Notification.Action.Builder((android.graphics.drawable.Icon)null,"Остановить",stop).build()).setOngoing(true).build());
  if(running){send("window.miniLength="+length+";window.miniConfigure?.()");return START_NOT_STICKY;}
  try{createWindow();gps=getSystemService(LocationManager.class);running=true;gps.requestLocationUpdates(LocationManager.GPS_PROVIDER,1000,0,this,Looper.getMainLooper());h.post(tick);}catch(Exception e){Toast.makeText(this,"Не удалось запустить MINI: "+e.getMessage(),Toast.LENGTH_LONG).show();stopSelf();}
  return START_NOT_STICKY;
 }
 private void createWindow(){
  wm=getSystemService(WindowManager.class);root=new LinearLayout(this);root.setOrientation(1);root.setBackgroundColor(Color.TRANSPARENT);
  LinearLayout header=new LinearLayout(this);header.setGravity(Gravity.CENTER_VERTICAL);header.setBackgroundColor(Color.rgb(232,203,164));root.addView(header,new LinearLayout.LayoutParams(-1,dp(34)));
  TextView grip=new TextView(this);grip.setText("  ⠿ MINI");grip.setTextColor(Color.rgb(57,37,26));header.addView(grip,new LinearLayout.LayoutParams(0,-1,1));
  Button expand=new Button(this);expand.setText("Профиль");expand.setTextSize(12);header.addView(expand,new LinearLayout.LayoutParams(dp(100),-1));expand.setOnClickListener(v->send("window.miniToggle?.()"));
  Button close=new Button(this);close.setText("×");header.addView(close,new LinearLayout.LayoutParams(dp(48),-1));close.setOnClickListener(v->stopSelf());
  web=new WebView(this);web.setBackgroundColor(Color.TRANSPARENT);root.addView(web,new LinearLayout.LayoutParams(-1,dp(180)));
  WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setGeolocationEnabled(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  web.addJavascriptInterface(new Bridge(),"MiniNative");
  web.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){Uri u=req.getUrl();return req.isForMainFrame()||!"https".equals(u.getScheme())||!"appassets.androidplatform.net".equals(u.getHost());}
   @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req){
    Uri u=req.getUrl();String p=u.getPath();
    if(!"https".equals(u.getScheme())||!"appassets.androidplatform.net".equals(u.getHost())||p==null||p.contains(".."))return error();
    try{String asset=p.equals("/mini.html")?"mini.html":"upstream"+p;String mime=p.endsWith(".html")?"text/html":p.endsWith(".js")?"application/javascript":p.endsWith(".css")?"text/css":p.endsWith(".json")?"application/json":p.endsWith(".svg")?"image/svg+xml":p.endsWith(".png")?"image/png":p.endsWith(".webp")?"image/webp":"application/octet-stream";return new WebResourceResponse(mime,mime.startsWith("text/")||mime.equals("application/javascript")||mime.equals("application/json")?"UTF-8":null,getAssets().open(asset));}catch(IOException e){return error();}
   }
  });
  web.setWebChromeClient(new WebChromeClient(){@Override public boolean onJsAlert(WebView v,String url,String msg,JsResult result){Toast.makeText(MiniService.this,msg,Toast.LENGTH_LONG).show();result.confirm();return true;}});
  int w=Math.min(dp(680),getResources().getDisplayMetrics().widthPixels-dp(12));
  lp=new WindowManager.LayoutParams(w,dp(214),WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,PixelFormat.TRANSLUCENT);lp.gravity=Gravity.TOP|Gravity.LEFT;restorePosition();
  grip.setOnTouchListener(new View.OnTouchListener(){float x,y;int ox,oy;public boolean onTouch(View v,MotionEvent e){if(e.getAction()==0){x=e.getRawX();y=e.getRawY();ox=lp.x;oy=lp.y;return true;}if(e.getAction()==2){lp.x=Math.max(0,Math.min(getResources().getDisplayMetrics().widthPixels-lp.width,ox+Math.round(e.getRawX()-x)));lp.y=Math.max(0,Math.min(getResources().getDisplayMetrics().heightPixels-lp.height,oy+Math.round(e.getRawY()-y)));wm.updateViewLayout(root,lp);return true;}if(e.getAction()==MotionEvent.ACTION_UP||e.getAction()==MotionEvent.ACTION_CANCEL)savePosition();return true;}});
  wm.addView(root,lp);windowAdded=true;updateBounds();web.loadUrl(ORIGIN+"/mini.html");
 }
 private WebResourceResponse error(){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
 private void send(String js){if(web!=null)web.evaluateJavascript(js,null);}
 @Override public void onLocationChanged(Location l){if(!running)return;last=l;try{JSONObject p=new JSONObject();p.put("timestamp",l.getTime());JSONObject c=new JSONObject();c.put("latitude",l.getLatitude());c.put("longitude",l.getLongitude());c.put("accuracy",l.getAccuracy());c.put("speed",l.hasSpeed()?l.getSpeed():JSONObject.NULL);c.put("heading",l.hasBearing()?l.getBearing():JSONObject.NULL);c.put("altitude",l.hasAltitude()?l.getAltitude():JSONObject.NULL);p.put("coords",c);send("window.miniLocation?.("+p+")");}catch(Exception ignored){}}
 @Override public void onProviderDisabled(String provider){last=null;send("window.miniError?.(2)");}
 @Override public void onProviderEnabled(String provider){}
 @Override public void onStatusChanged(String provider,int status,Bundle extras){}
 private class Bridge{
  @JavascriptInterface public int trainLength(){return length;}
  @JavascriptInterface public void resize(int cssHeight){h.post(()->{if(!windowAdded||web==null||lp==null)return;desiredHeight=Math.max(80,Math.min(2000,cssHeight));updateBounds();});}
  @JavascriptInterface public void focusable(boolean focus){h.post(()->{if(!windowAdded||lp==null||web==null)return;if(focus){lp.flags&=~WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;lp.softInputMode=WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE;}else{((android.view.inputmethod.InputMethodManager)getSystemService(INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(web.getWindowToken(),0);lp.flags|=WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;}wm.updateViewLayout(root,lp);if(focus)web.requestFocus();});}
 }
 @Override public void onDestroy(){running=false;h.removeCallbacksAndMessages(null);if(gps!=null)gps.removeUpdates(this);if(root!=null&&wm!=null&&windowAdded)try{savePosition();windowAdded=false;wm.removeView(root);}catch(Exception ignored){}if(web!=null){web.removeJavascriptInterface("MiniNative");web.destroy();web=null;}stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}
}
