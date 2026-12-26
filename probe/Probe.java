package local.shared.probe;
import android.widget.*;
public class Probe extends android.app.Activity {
 public void onCreate(android.os.Bundle b){
 super.onCreate(b);
 LinearLayout view=new LinearLayout(this);view.setOrientation(1);view.setPadding(45,180,45,20);
 EditText input=new EditText(this);input.setHint("Agent");view.addView(input);
 Button save=new Button(this);save.setText("Save");view.addView(save);
 TextView out=new TextView(this);out.setTextSize(24);view.addView(out);
 android.content.SharedPreferences p=getPreferences(0);out.setText(p.getString("last","Start"));
 save.setOnClickListener(v->{String s=input.getText().toString();p.edit().putString("last",s).apply();out.setText(s);});
 setContentView(view);
 }}
