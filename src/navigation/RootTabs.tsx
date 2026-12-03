import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Dumbbell, Shirt, Swords, Trophy } from 'lucide-react-native';
import { Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ArenaScreen } from '../screens/ArenaScreen';
import { GymScreen } from '../screens/GymScreen';
import { LockerRoomScreen } from '../screens/LockerRoomScreen';
import { RankingsScreen } from '../screens/RankingsScreen';
import { colors } from '../theme/colors';

export type RootTabParamList = {
  LockerRoom: undefined;
  Gym: undefined;
  Arena: undefined;
  Rankings: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();

export function RootTabs() {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 12);
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.cardBorder,
          borderTopWidth: 1,
          height: 62 + bottomPad,
          paddingTop: 8,
          paddingBottom: bottomPad,
        },
        tabBarActiveTintColor: colors.gold,
        tabBarInactiveTintColor: colors.secondary,
        tabBarLabel: ({ color, children }) => (
          <Text style={{ color, fontSize: 11, lineHeight: 14, fontWeight: '700', marginTop: 4, textAlign: 'center' }}>
            {children}
          </Text>
        ),
      }}
    >
      <Tab.Screen
        name="LockerRoom"
        component={LockerRoomScreen}
        options={{
          title: 'Locker Room',
          tabBarIcon: ({ color, size }) => <Shirt color={color} size={size} />,
        }}
      />
      <Tab.Screen
        name="Gym"
        component={GymScreen}
        options={{
          title: 'The Gym',
          tabBarIcon: ({ color, size }) => <Dumbbell color={color} size={size} />,
        }}
      />
      <Tab.Screen
        name="Arena"
        component={ArenaScreen}
        options={{
          title: 'The Arena',
          tabBarIcon: ({ color, size }) => <Swords color={color} size={size} />,
        }}
      />
      <Tab.Screen
        name="Rankings"
        component={RankingsScreen}
        options={{
          title: 'Rankings',
          tabBarIcon: ({ color, size }) => <Trophy color={color} size={size} />,
        }}
      />
    </Tab.Navigator>
  );
}
