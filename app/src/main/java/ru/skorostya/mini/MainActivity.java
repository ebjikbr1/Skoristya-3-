package ru.skorostya.mini;
import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.graphics.Color;
import android.widget.*;
public class MainActivity extends Activity {
 private EditText length;
 @Override public void onCreate(Bundle state) {
  super.onCreate(state);
  LinearLayout root=new LinearLayout(this);root.setOrientation(1);root.setPadding(24,24,24,24);root.setBackgroundColor(Color.rgb(232,203,164));
  TextView title=new TextView(this);title.setText("Скоростя MINI");title.setTextSize(26);root.addView(title);
  TextView desc=new TextView(this);desc.setText("Экспериментальная справочная панель. Укажите фактическую полную длину состава в метрах с локомотивом.");root.addView(desc);
  length=new EditText(this);length.setInputType(2);length.setHint("Длина состава, м");length.setText(getPreferences(0).getString("length",""));root.addView(length);
  Button start=new Button(this);start.setText("Запустить MINI");root.addView(start);start.setOnClickListener(v->startMini());
  Button stop=new Button(this);stop.setText("Остановить MINI");root.addView(stop);stop.setOnClickListener(v->stopService(new Intent(this,MiniService.class)));
  setContentView(root);
 }
 private void startMini(){
  int metres;try{metres=Integer.parseInt(length.getText().toString().trim());if(metres<=0||metres>10000)throw new Exception();}catch(Exception e){length.setError("Укажите фактическую длину в метрах");return;}
  if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},1);return;}
  if(!Settings.canDrawOverlays(this)){startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+getPackageName())));return;}
  getPreferences(0).edit().putString("length",String.valueOf(metres)).apply();
  try{startForegroundService(new Intent(this,MiniService.class).putExtra("length",metres));moveTaskToBack(true);}catch(Exception e){Toast.makeText(this,e.getMessage(),Toast.LENGTH_LONG).show();}
 }
}
